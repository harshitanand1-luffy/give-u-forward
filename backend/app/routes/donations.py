"""Donation routes: CRUD, review, accept, pickup, images."""

import json
import logging
import os
import sqlite3
import uuid
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from starlette.responses import FileResponse

from app.database import connect
from app.schemas import DonationReview, PickupUpdate

logger = logging.getLogger("giveuforward.donations")
router = APIRouter(prefix="/api/donations", tags=["donations"])

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_DONATION_IMAGES = 5


# ── Shared helpers ──────────────────────────────────────────────


def _upload_dir() -> Path:
    d = Path(os.getenv("UPLOAD_DIRECTORY", str(Path(__file__).resolve().parents[2] / "data" / "uploads"))).expanduser()
    d.mkdir(parents=True, exist_ok=True)
    return d


def _detect_mime(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and len(data) >= 12 and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def current_user(authorization: Annotated[str | None, Header()] = None) -> sqlite3.Row:
    from app.security import read_access_token
    scheme, _, token = (authorization or "").partition(" ")
    claims = read_access_token(token) if scheme.lower() == "bearer" else None
    if not claims:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED,
                            detail="Authentication required", headers={"WWW-Authenticate": "Bearer"})
    with connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (claims.get("sub"),)).fetchone()
    if not user or user["status"] != "active":
        raise HTTPException(status_code=401, detail="Account is not active")
    return user


def _record_event(conn: sqlite3.Connection, donation_id: int, actor_id: int | None,
                  event_type: str, message: str) -> None:
    conn.execute("INSERT INTO donation_events(donation_id, actor_id, event_type, message) VALUES (?, ?, ?, ?)",
                 (donation_id, actor_id, event_type, message))


def _donation_payload(conn: sqlite3.Connection, donation_id: int) -> dict[str, object]:
    """Single source of truth for building a full donation response."""
    d = conn.execute(
        """SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
           FROM donations d JOIN users donor ON donor.id = d.donor_id
           LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id WHERE d.id = ?""",
        (donation_id,),
    ).fetchone()
    pickup = conn.execute("SELECT * FROM pickup_requests WHERE donation_id = ?", (donation_id,)).fetchone()
    events = conn.execute(
        """SELECT e.id, e.event_type, e.message, e.created_at, u.name AS actor_name
           FROM donation_events e LEFT JOIN users u ON u.id = e.actor_id
           WHERE e.donation_id = ? ORDER BY e.id""",
        (donation_id,),
    ).fetchall()
    images = conn.execute(
        "SELECT id, original_name, content_type, size_bytes, uploaded_at FROM donation_images WHERE donation_id = ? ORDER BY id",
        (donation_id,),
    ).fetchall()
    return {
        "id": d["id"], "title": d["title"], "category": d["category"],
        "description": d["description"], "item_condition": d["item_condition"],
        "quantity": d["quantity"], "status": d["status"],
        "review_note": d["review_note"],
        "review_checklist": json.loads(d["review_checklist"]) if d["review_checklist"] else None,
        "created_at": d["created_at"],
        "images": [dict(i) for i in images],
        "donor": {"id": d["donor_id"], "name": d["donor_name"]},
        "ngo": {"id": d["accepted_ngo_id"], "name": d["ngo_name"]} if d["accepted_ngo_id"] else None,
        "pickup": dict(pickup) if pickup else None,
        "events": [dict(e) for e in events],
    }


# ── Routes ──────────────────────────────────────────────────────


@router.get("")
def list_donations(user: Annotated[sqlite3.Row, Depends(current_user)]) -> dict:
    with connect() as conn:
        if user["role"] == "user":
            rows = conn.execute(
                """SELECT d.id FROM donations d WHERE d.donor_id = ? ORDER BY d.id DESC""",
                (user["id"],),
            ).fetchall()
        elif user["role"] == "ngo":
            rows = conn.execute(
                """SELECT d.id FROM donations d
                   WHERE d.status = 'available' OR d.accepted_ngo_id = ?
                   ORDER BY CASE WHEN d.status='available' THEN 0 ELSE 1 END, d.id DESC""",
                (user["id"],),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT d.id FROM donations d ORDER BY CASE WHEN d.status='pending_review' THEN 0 ELSE 1 END, d.id DESC"
            ).fetchall()
        donations = [_donation_payload(conn, row["id"]) for row in rows]
    return {"donations": donations}


@router.post("", status_code=201)
async def create_donation(
    title: Annotated[str, Form(min_length=3, max_length=120)],
    category: Annotated[str, Form(min_length=2, max_length=60)],
    description: Annotated[str, Form(min_length=10, max_length=1500)],
    item_condition: Annotated[Literal["new", "good", "fair"], Form()],
    quantity: Annotated[int, Form(ge=1, le=500)],
    pickup_address: Annotated[str, Form(min_length=8, max_length=400)],
    pickup_date: Annotated[str, Form(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    images: Annotated[list[UploadFile], File()],
    user: Annotated[sqlite3.Row, Depends(current_user)],
) -> dict:
    from datetime import date
    if user["role"] != "user":
        raise HTTPException(status_code=403, detail="Only donor accounts can submit items")
    try:
        parsed = date.fromisoformat(pickup_date)
    except ValueError as e:
        raise HTTPException(status_code=422, detail="Pickup date must be a valid calendar date") from e
    if parsed < date.today():
        raise HTTPException(status_code=422, detail="Pickup date must be today or a future date")
    if not images or len(images) > MAX_DONATION_IMAGES:
        raise HTTPException(status_code=422, detail=f"Upload between 1 and {MAX_DONATION_IMAGES} item photos")

    storage = _upload_dir()
    saved: list[tuple[str, str, str, int]] = []
    try:
        for upload in images:
            data = await upload.read(MAX_IMAGE_BYTES + 1)
            if len(data) > MAX_IMAGE_BYTES:
                raise HTTPException(status_code=413, detail="Each item photo must be 5 MB or smaller")
            mime = _detect_mime(data)
            if not mime:
                raise HTTPException(status_code=415, detail="Photos must be valid JPEG, PNG, or WebP images")
            name = f"{uuid.uuid4().hex}.{mime.split('/')[1]}"
            (storage / name).write_bytes(data)
            saved.append((name, Path(upload.filename or "item-photo").name[:180], mime, len(data)))

        with connect() as conn:
            cur = conn.execute(
                """INSERT INTO donations(donor_id, title, category, description, item_condition,
                   quantity, pickup_address, pickup_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (user["id"], " ".join(title.split()), category.strip(), description.strip(),
                 item_condition, quantity, pickup_address.strip(), pickup_date),
            )
            did = cur.lastrowid
            conn.execute("INSERT INTO pickup_requests(donation_id, preferred_date, address) VALUES (?, ?, ?)",
                         (did, pickup_date, pickup_address.strip()))
            for sname, oname, ctype, size in saved:
                conn.execute(
                    """INSERT INTO donation_images(donation_id, storage_name, original_name, content_type, size_bytes)
                       VALUES (?, ?, ?, ?, ?)""",
                    (did, sname, oname, ctype, size),
                )
            _record_event(conn, did, user["id"], "submitted",
                          f"Donation with {len(saved)} photo(s) and pickup request submitted for staff review.")
            result = _donation_payload(conn, did)
    except Exception:
        for sname, _, _, _ in saved:
            (storage / sname).unlink(missing_ok=True)
        raise
    return {"donation": result}


@router.get("/{donation_id}/images/{image_id}")
def get_donation_image(
    donation_id: int, image_id: int,
    user: Annotated[sqlite3.Row, Depends(current_user)],
) -> FileResponse:
    with connect() as conn:
        d = conn.execute("SELECT id, donor_id, status, accepted_ngo_id FROM donations WHERE id = ?",
                         (donation_id,)).fetchone()
        if not d:
            raise HTTPException(status_code=404, detail="Donation not found")
        allowed = (user["role"] == "admin" or user["id"] == d["donor_id"]
                   or (user["role"] == "ngo" and (d["status"] == "available" or d["accepted_ngo_id"] == user["id"])))
        if not allowed:
            raise HTTPException(status_code=403, detail="You cannot view this item's photos")
        img = conn.execute("SELECT storage_name, content_type FROM donation_images WHERE id = ? AND donation_id = ?",
                           (image_id, donation_id)).fetchone()
    if not img:
        raise HTTPException(status_code=404, detail="Photo not found")
    path = _upload_dir() / img["storage_name"]
    if not path.is_file():
        logger.error("Stored donation image is missing: %s", img["storage_name"])
        raise HTTPException(status_code=404, detail="Stored photo is unavailable")
    return FileResponse(path, media_type=img["content_type"],
                        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


@router.post("/{donation_id}/review")
def review_donation(
    donation_id: int, payload: DonationReview,
    user: Annotated[sqlite3.Row, Depends(current_user)],
) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Staff access required")
    next_status = "available" if payload.decision == "approve" else "rejected"
    note = payload.note.strip()
    required = {"description_clear", "condition_acceptable", "safe_to_distribute", "photos_match"}
    if set(payload.checklist) != required:
        raise HTTPException(status_code=422, detail="Complete all four review checklist items")
    if payload.decision == "approve" and not all(payload.checklist.values()):
        raise HTTPException(status_code=422, detail="Approval requires every safety and quality check to pass")
    if payload.decision == "reject" and not note:
        raise HTTPException(status_code=422, detail="Add a reason when rejecting an item")

    with connect() as conn:
        d = conn.execute("SELECT * FROM donations WHERE id = ?", (donation_id,)).fetchone()
        if not d:
            raise HTTPException(status_code=404, detail="Donation not found")
        if d["status"] != "pending_review":
            raise HTTPException(status_code=409, detail="This item has already been reviewed")
        if payload.decision == "approve":
            cnt = conn.execute("SELECT COUNT(*) AS count FROM donation_images WHERE donation_id = ?",
                               (donation_id,)).fetchone()["count"]
            if cnt == 0:
                raise HTTPException(status_code=422, detail="At least one item photo is required before approval")
        conn.execute(
            """UPDATE donations SET status=?, review_note=?, reviewer_id=?, reviewed_at=datetime('now'),
               review_checklist=? WHERE id=?""",
            (next_status, note or None, user["id"], json.dumps(payload.checklist, sort_keys=True), donation_id),
        )
        msg = (f"Item approved by staff.{f' Note: {note}' if note else ''}" if next_status == "available"
               else f"Item was not approved by staff.{f' Note: {note}' if note else ''}")
        _record_event(conn, donation_id, user["id"], payload.decision, msg)
        result = _donation_payload(conn, donation_id)
    return {"donation": result}


@router.post("/{donation_id}/accept")
def accept_donation(
    donation_id: int,
    user: Annotated[sqlite3.Row, Depends(current_user)],
) -> dict:
    if user["role"] != "ngo":
        raise HTTPException(status_code=403, detail="NGO partner access required")
    with connect() as conn:
        d = conn.execute("SELECT * FROM donations WHERE id = ?", (donation_id,)).fetchone()
        if not d:
            raise HTTPException(status_code=404, detail="Donation not found")
        if d["status"] != "available":
            raise HTTPException(status_code=409, detail="This donation is no longer available")
        conn.execute("UPDATE donations SET status='accepted', accepted_ngo_id=?, accepted_at=datetime('now') WHERE id=? AND status='available'",
                     (user["id"], donation_id))
        conn.execute("UPDATE pickup_requests SET status='scheduled', updated_at=datetime('now') WHERE donation_id=?",
                     (donation_id,))
        _record_event(conn, donation_id, user["id"], "accepted",
                      f"Accepted by {user['name']}. Pickup is scheduled for the donor's preferred date.")
        result = _donation_payload(conn, donation_id)
    return {"donation": result}


@router.post("/{donation_id}/pickup")
def update_pickup(
    donation_id: int, payload: PickupUpdate,
    user: Annotated[sqlite3.Row, Depends(current_user)],
) -> dict:
    with connect() as conn:
        d = conn.execute(
            """SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
               FROM donations d JOIN users donor ON donor.id=d.donor_id
               LEFT JOIN users ngo ON ngo.id=d.accepted_ngo_id WHERE d.id=?""",
            (donation_id,),
        ).fetchone()
        if not d:
            raise HTTPException(status_code=404, detail="Donation not found")
        if user["role"] != "admin" and not (user["role"] == "ngo" and user["id"] == d["accepted_ngo_id"]):
            raise HTTPException(status_code=403, detail="Assigned NGO or staff access required")
        expected_pickup = "scheduled" if payload.status == "picked_up" else "picked_up"
        if d["status"] != ("accepted" if payload.status == "picked_up" else "picked_up"):
            raise HTTPException(status_code=409, detail=(
                "Pickup must be scheduled before it can be marked picked up" if payload.status == "picked_up"
                else "Item must be picked up before it can be marked delivered"))
        pickup = conn.execute("SELECT status FROM pickup_requests WHERE donation_id=?", (donation_id,)).fetchone()
        if not pickup or pickup["status"] != expected_pickup:
            raise HTTPException(status_code=409, detail="Pickup request is not at the expected stage")

        msg = "Item collected from the donor." if payload.status == "picked_up" else "Item delivered to the beneficiary."
        if payload.note.strip():
            msg += f" Note: {payload.note.strip()}"
        conn.execute("UPDATE pickup_requests SET status=?, updated_at=datetime('now') WHERE donation_id=?",
                     (payload.status, donation_id))
        conn.execute("UPDATE donations SET status=? WHERE id=?", (payload.status, donation_id))
        _record_event(conn, donation_id, user["id"], payload.status, msg)
        result = _donation_payload(conn, donation_id)
    return {"donation": result}
