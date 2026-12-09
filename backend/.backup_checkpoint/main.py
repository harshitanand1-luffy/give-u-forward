import logging
import json
import os
import re
import secrets
import smtplib
import sqlite3
import time
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from starlette.responses import FileResponse

from app.database import connect, initialize_database
from app.email import send_otp_email, smtp_settings
from app.security import (
    create_access_token,
    hash_password,
    hash_secret,
    read_access_token,
    secret_key,
    verify_password,
)

logger = logging.getLogger("giveuforward.auth")
app = FastAPI(title="Give U Forward API", version="1.0.0")
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_DONATION_IMAGES = 5
IMAGE_SIGNATURES = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
}
DEMO_PASSWORD = "GiveForwardDemo2026!"
DEMO_ACCOUNTS = (
    ("user", "Demo User", "demo.user@example.com"),
    ("ngo", "Demo NGO", "demo.ngo@example.com"),
    ("admin", "Demo Staff", "demo.staff@example.com"),
)


def _demo_accounts_enabled() -> bool:
    return (
        os.getenv("APP_ENV", "development") == "development"
        and os.getenv("ENABLE_DEMO_ACCOUNTS", "").lower() == "true"
    )


origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://localhost:8443"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


class OtpRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)


class OtpVerification(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)
    code: str = Field(pattern=r"^\d{6}$")
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=12, max_length=128)


class InviteRegistration(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: str = Field(min_length=3, max_length=254)
    registration_number: str | None = Field(default=None, max_length=100)
    access_key: str = Field(min_length=16, max_length=200)
    password: str = Field(min_length=12, max_length=128)


class SignIn(BaseModel):
    role: Literal["user", "ngo", "admin"]
    identifier: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class ApplicationDecision(BaseModel):
    status: Literal["active", "rejected"]


class DonationReview(BaseModel):
    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)
    checklist: dict[str, bool]


class PickupUpdate(BaseModel):
    status: Literal["picked_up", "delivered"]
    note: str = Field(default="", max_length=500)


def _clean_name(name: str) -> str:
    cleaned = " ".join(name.split())
    if not cleaned:
        raise HTTPException(status_code=422, detail="Name is required")
    return cleaned


def _normalize_identifier(value: str) -> tuple[str, str, str]:
    value = value.strip()
    if "@" in value:
        email = value.lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise HTTPException(status_code=422, detail="Enter a valid email address")
        return email, email, ""
    digits = re.sub(r"[\s().-]", "", value)
    if not re.fullmatch(r"\+?[1-9]\d{7,14}", digits):
        raise HTTPException(
            status_code=422,
            detail="Enter a valid email address or international phone number",
        )
    return digits, "", digits


def _user_payload(row: sqlite3.Row) -> dict[str, object]:
    return {
        "id": row["id"],
        "role": row["role"],
        "name": row["name"],
        "email": row["email"],
        "phone": row["phone"],
        "status": row["status"],
    }


def _record_donation_event(
    connection: sqlite3.Connection,
    donation_id: int,
    actor_id: int | None,
    event_type: str,
    message: str,
) -> None:
    connection.execute(
        """
        INSERT INTO donation_events(donation_id, actor_id, event_type, message)
        VALUES (?, ?, ?, ?)
        """,
        (donation_id, actor_id, event_type, message),
    )


def _donation_payload(
    connection: sqlite3.Connection, donation: sqlite3.Row
) -> dict[str, object]:
    pickup = connection.execute(
        "SELECT * FROM pickup_requests WHERE donation_id = ?",
        (donation["id"],),
    ).fetchone()
    events = connection.execute(
        """
        SELECT e.id, e.event_type, e.message, e.created_at, u.name AS actor_name
        FROM donation_events e
        LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.donation_id = ?
        ORDER BY e.id
        """,
        (donation["id"],),
    ).fetchall()
    images = connection.execute(
        """
        SELECT id, original_name, content_type, size_bytes, uploaded_at
        FROM donation_images WHERE donation_id = ? ORDER BY id
        """,
        (donation["id"],),
    ).fetchall()
    return {
        "id": donation["id"],
        "title": donation["title"],
        "category": donation["category"],
        "description": donation["description"],
        "item_condition": donation["item_condition"],
        "quantity": donation["quantity"],
        "status": donation["status"],
        "review_note": donation["review_note"],
        "review_checklist": (
            json.loads(donation["review_checklist"])
            if donation["review_checklist"]
            else None
        ),
        "created_at": donation["created_at"],
        "images": [dict(image) for image in images],
        "donor": {"id": donation["donor_id"], "name": donation["donor_name"]},
        "ngo": (
            {"id": donation["accepted_ngo_id"], "name": donation["ngo_name"]}
            if donation["accepted_ngo_id"]
            else None
        ),
        "pickup": dict(pickup) if pickup else None,
        "events": [dict(event) for event in events],
    }


async def _read_image_upload(upload: UploadFile) -> bytes:
    data = await upload.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413, detail="Each item photo must be 5 MB or smaller"
        )
    return data


def _image_content_type(data: bytes) -> str | None:
    if any(data.startswith(signature) for signature in IMAGE_SIGNATURES["image/jpeg"]):
        return "image/jpeg"
    if any(data.startswith(signature) for signature in IMAGE_SIGNATURES["image/png"]):
        return "image/png"
    if (
        data.startswith(b"RIFF")
        and len(data) >= 12
        and data[8:12] == b"WEBP"
    ):
        return "image/webp"
    return None


def _current_user(
    authorization: Annotated[str | None, Header()] = None,
) -> sqlite3.Row:
    scheme, _, token = (authorization or "").partition(" ")
    claims = read_access_token(token) if scheme.lower() == "bearer" else None
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    with connect() as connection:
        user = connection.execute(
            "SELECT * FROM users WHERE id = ?", (claims.get("sub"),)
        ).fetchone()
    if not user or user["status"] != "active":
        raise HTTPException(status_code=401, detail="Account is not active")
    return user


def _require_admin(user: Annotated[sqlite3.Row, Depends(_current_user)]) -> sqlite3.Row:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Staff access required")
    return user


@app.on_event("startup")
def startup() -> None:
    secret_key()
    initialize_database()
    if _demo_accounts_enabled():
        with connect() as connection:
            demo_user_ids: dict[str, int] = {}
            for role, name, email in DEMO_ACCOUNTS:
                existing = connection.execute(
                    "SELECT id FROM users WHERE email = ?", (email,)
                ).fetchone()
                if existing:
                    demo_user_ids[role] = existing["id"]
                    continue
                cursor = connection.execute(
                    """
                    INSERT INTO users(role, name, email, password_hash, status)
                    VALUES (?, ?, ?, ?, 'active')
                    """,
                    (role, name, email, hash_password(DEMO_PASSWORD)),
                )
                demo_user_ids[role] = cursor.lastrowid

            count = connection.execute(
                "SELECT COUNT(*) AS count FROM donations"
            ).fetchone()["count"]
            if count == 0:
                donor_id = demo_user_ids["user"]
                demo_donations = (
                    (
                        "Warm winter jackets",
                        "Clothing",
                        "Four clean, warm jackets in mixed adult sizes, ready for a new home.",
                        "good",
                        4,
                        "12 MG Road, Tumakuru, Karnataka",
                        (date.today() + timedelta(days=7)).isoformat(),
                        "pending_review",
                    ),
                    (
                        "School notebooks and art kits",
                        "Education",
                        "Unused notebooks, pencils and drawing supplies for primary school students.",
                        "new",
                        12,
                        "12 MG Road, Tumakuru, Karnataka",
                        (date.today() + timedelta(days=9)).isoformat(),
                        "available",
                    ),
                )
                for item in demo_donations:
                    cursor = connection.execute(
                        """
                        INSERT INTO donations(
                            donor_id, title, category, description, item_condition,
                            quantity, pickup_address, pickup_date, status,
                            reviewer_id, reviewed_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'available'
                            THEN datetime('now') ELSE NULL END)
                        """,
                        (
                            donor_id,
                            *item[:8],
                            demo_user_ids["admin"] if item[7] == "available" else None,
                            item[7],
                        ),
                    )
                    donation_id = cursor.lastrowid
                    connection.execute(
                        """
                        INSERT INTO pickup_requests(donation_id, preferred_date, address)
                        VALUES (?, ?, ?)
                        """,
                        (donation_id, item[6], item[5]),
                    )
                    _record_donation_event(
                        connection,
                        donation_id,
                        donor_id,
                        "submitted",
                        "Donation and pickup request submitted for staff review.",
                    )
                    if item[7] == "available":
                        _record_donation_event(
                            connection,
                            donation_id,
                            demo_user_ids["admin"],
                            "approved",
                            "Item reviewed and approved. It is now available to NGO partners.",
                        )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/donations")
def list_donations(
    user: Annotated[sqlite3.Row, Depends(_current_user)],
) -> dict[str, list[dict[str, object]]]:
    with connect() as connection:
        if user["role"] == "user":
            rows = connection.execute(
                """
                SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
                FROM donations d
                JOIN users donor ON donor.id = d.donor_id
                LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id
                WHERE d.donor_id = ?
                ORDER BY d.id DESC
                """,
                (user["id"],),
            ).fetchall()
        elif user["role"] == "ngo":
            rows = connection.execute(
                """
                SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
                FROM donations d
                JOIN users donor ON donor.id = d.donor_id
                LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id
                WHERE d.status = 'available'
                   OR d.accepted_ngo_id = ?
                ORDER BY CASE WHEN d.status = 'available' THEN 0 ELSE 1 END, d.id DESC
                """,
                (user["id"],),
            ).fetchall()
        else:
            rows = connection.execute(
                """
                SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
                FROM donations d
                JOIN users donor ON donor.id = d.donor_id
                LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id
                ORDER BY CASE WHEN d.status = 'pending_review' THEN 0 ELSE 1 END, d.id DESC
                """
            ).fetchall()
        donations = [_donation_payload(connection, row) for row in rows]
    return {"donations": donations}


@app.post("/api/donations", status_code=201)
async def create_donation(
    title: Annotated[str, Form(min_length=3, max_length=120)],
    category: Annotated[str, Form(min_length=2, max_length=60)],
    description: Annotated[str, Form(min_length=10, max_length=1500)],
    item_condition: Annotated[Literal["new", "good", "fair"], Form()],
    quantity: Annotated[int, Form(ge=1, le=500)],
    pickup_address: Annotated[str, Form(min_length=8, max_length=400)],
    pickup_date: Annotated[str, Form(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    images: Annotated[list[UploadFile], File()],
    user: Annotated[sqlite3.Row, Depends(_current_user)],
) -> dict[str, object]:
    if user["role"] != "user":
        raise HTTPException(status_code=403, detail="Only donor accounts can submit items")
    try:
        parsed_pickup_date = date.fromisoformat(pickup_date)
    except ValueError as error:
        raise HTTPException(
            status_code=422, detail="Pickup date must be a valid calendar date"
        ) from error
    if parsed_pickup_date < date.today():
        raise HTTPException(
            status_code=422, detail="Pickup date must be today or a future date"
        )
    if not images or len(images) > MAX_DONATION_IMAGES:
        raise HTTPException(
            status_code=422,
            detail=f"Upload between 1 and {MAX_DONATION_IMAGES} item photos",
        )

    storage_directory = Path(
        os.getenv(
            "UPLOAD_DIRECTORY",
            str(Path(__file__).resolve().parents[1] / "data" / "uploads"),
        )
    ).expanduser()
    storage_directory.mkdir(parents=True, exist_ok=True)
    saved_files: list[tuple[str, str, str, int]] = []
    try:
        for upload in images:
            data = await _read_image_upload(upload)
            content_type = _image_content_type(data)
            if not content_type:
                raise HTTPException(
                    status_code=415,
                    detail="Photos must be valid JPEG, PNG, or WebP images",
                )
            storage_name = f"{uuid.uuid4().hex}.{content_type.split('/')[1]}"
            (storage_directory / storage_name).write_bytes(data)
            saved_files.append(
                (
                    storage_name,
                    Path(upload.filename or "item-photo").name[:180],
                    content_type,
                    len(data),
                )
            )

        with connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO donations(
                    donor_id, title, category, description, item_condition, quantity,
                    pickup_address, pickup_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user["id"],
                    " ".join(title.split()),
                    category.strip(),
                    description.strip(),
                    item_condition,
                    quantity,
                    pickup_address.strip(),
                    pickup_date,
                ),
            )
            donation_id = cursor.lastrowid
            connection.execute(
                """
                INSERT INTO pickup_requests(donation_id, preferred_date, address)
                VALUES (?, ?, ?)
                """,
                (donation_id, pickup_date, pickup_address.strip()),
            )
            for storage_name, original_name, content_type, size_bytes in saved_files:
                connection.execute(
                    """
                    INSERT INTO donation_images(
                        donation_id, storage_name, original_name, content_type, size_bytes
                    ) VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        donation_id,
                        storage_name,
                        original_name,
                        content_type,
                        size_bytes,
                    ),
                )
            _record_donation_event(
                connection,
                donation_id,
                user["id"],
                "submitted",
                f"Donation with {len(saved_files)} photo(s) and pickup request submitted for staff review.",
            )
            donation = connection.execute(
                """
                SELECT d.*, donor.name AS donor_name, NULL AS ngo_name
                FROM donations d JOIN users donor ON donor.id = d.donor_id
                WHERE d.id = ?
                """,
                (donation_id,),
            ).fetchone()
            result = _donation_payload(connection, donation)
    except Exception:
        for storage_name, _, _, _ in saved_files:
            (storage_directory / storage_name).unlink(missing_ok=True)
        raise
    return {"donation": result}


@app.get("/api/donations/{donation_id}/images/{image_id}")
def get_donation_image(
    donation_id: int,
    image_id: int,
    user: Annotated[sqlite3.Row, Depends(_current_user)],
) -> FileResponse:
    with connect() as connection:
        donation = connection.execute(
            """
            SELECT id, donor_id, status, accepted_ngo_id
            FROM donations WHERE id = ?
            """,
            (donation_id,),
        ).fetchone()
        if not donation:
            raise HTTPException(status_code=404, detail="Donation not found")
        allowed = (
            user["role"] == "admin"
            or user["id"] == donation["donor_id"]
            or (
                user["role"] == "ngo"
                and (
                    donation["status"] == "available"
                    or donation["accepted_ngo_id"] == user["id"]
                )
            )
        )
        if not allowed:
            raise HTTPException(status_code=403, detail="You cannot view this item's photos")
        image = connection.execute(
            """
            SELECT storage_name, content_type
            FROM donation_images WHERE id = ? AND donation_id = ?
            """,
            (image_id, donation_id),
        ).fetchone()
    if not image:
        raise HTTPException(status_code=404, detail="Photo not found")

    storage_directory = Path(
        os.getenv(
            "UPLOAD_DIRECTORY",
            str(Path(__file__).resolve().parents[1] / "data" / "uploads"),
        )
    ).expanduser()
    image_path = storage_directory / image["storage_name"]
    if not image_path.is_file():
        logger.error("Stored donation image is missing: %s", image["storage_name"])
        raise HTTPException(status_code=404, detail="Stored photo is unavailable")
    return FileResponse(
        image_path,
        media_type=image["content_type"],
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.post("/api/donations/{donation_id}/review")
def review_donation(
    donation_id: int,
    payload: DonationReview,
    user: Annotated[sqlite3.Row, Depends(_require_admin)],
) -> dict[str, object]:
    next_status = "available" if payload.decision == "approve" else "rejected"
    note = payload.note.strip()
    required_checks = {
        "description_clear",
        "condition_acceptable",
        "safe_to_distribute",
        "photos_match",
    }
    if set(payload.checklist) != required_checks:
        raise HTTPException(
            status_code=422,
            detail="Complete all four review checklist items",
        )
    if payload.decision == "approve" and not all(payload.checklist.values()):
        raise HTTPException(
            status_code=422,
            detail="Approval requires every safety and quality check to pass",
        )
    if payload.decision == "reject" and not note:
        raise HTTPException(
            status_code=422, detail="Add a reason when rejecting an item"
        )
    with connect() as connection:
        donation = connection.execute(
            "SELECT * FROM donations WHERE id = ?", (donation_id,)
        ).fetchone()
        if not donation:
            raise HTTPException(status_code=404, detail="Donation not found")
        if donation["status"] != "pending_review":
            raise HTTPException(status_code=409, detail="This item has already been reviewed")
        if payload.decision == "approve":
            image_count = connection.execute(
                "SELECT COUNT(*) AS count FROM donation_images WHERE donation_id = ?",
                (donation_id,),
            ).fetchone()["count"]
            if image_count == 0:
                raise HTTPException(
                    status_code=422,
                    detail="At least one item photo is required before approval",
                )
        connection.execute(
            """
            UPDATE donations
            SET status = ?, review_note = ?, reviewer_id = ?, reviewed_at = datetime('now'),
                review_checklist = ?
            WHERE id = ?
            """,
            (
                next_status,
                note or None,
                user["id"],
                json.dumps(payload.checklist, sort_keys=True),
                donation_id,
            ),
        )
        message = (
            f"Item approved by staff.{f' Note: {note}' if note else ''}"
            if next_status == "available"
            else f"Item was not approved by staff.{f' Note: {note}' if note else ''}"
        )
        _record_donation_event(
            connection, donation_id, user["id"], payload.decision, message
        )
        result_row = connection.execute(
            """
            SELECT d.*, donor.name AS donor_name, NULL AS ngo_name
            FROM donations d JOIN users donor ON donor.id = d.donor_id
            WHERE d.id = ?
            """,
            (donation_id,),
        ).fetchone()
        result = _donation_payload(connection, result_row)
    return {"donation": result}


@app.post("/api/donations/{donation_id}/accept")
def accept_donation(
    donation_id: int,
    user: Annotated[sqlite3.Row, Depends(_current_user)],
) -> dict[str, object]:
    if user["role"] != "ngo":
        raise HTTPException(status_code=403, detail="NGO partner access required")
    with connect() as connection:
        donation = connection.execute(
            "SELECT * FROM donations WHERE id = ?", (donation_id,)
        ).fetchone()
        if not donation:
            raise HTTPException(status_code=404, detail="Donation not found")
        if donation["status"] != "available":
            raise HTTPException(status_code=409, detail="This donation is no longer available")
        connection.execute(
            """
            UPDATE donations
            SET status = 'accepted', accepted_ngo_id = ?, accepted_at = datetime('now')
            WHERE id = ? AND status = 'available'
            """,
            (user["id"], donation_id),
        )
        connection.execute(
            """
            UPDATE pickup_requests
            SET status = 'scheduled', updated_at = datetime('now')
            WHERE donation_id = ?
            """,
            (donation_id,),
        )
        _record_donation_event(
            connection,
            donation_id,
            user["id"],
            "accepted",
            f"Accepted by {user['name']}. Pickup is scheduled for the donor's preferred date.",
        )
        row = connection.execute(
            """
            SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
            FROM donations d JOIN users donor ON donor.id = d.donor_id
            JOIN users ngo ON ngo.id = d.accepted_ngo_id
            WHERE d.id = ?
            """,
            (donation_id,),
        ).fetchone()
        result = _donation_payload(connection, row)
    return {"donation": result}


@app.post("/api/donations/{donation_id}/pickup")
def update_pickup(
    donation_id: int,
    payload: PickupUpdate,
    user: Annotated[sqlite3.Row, Depends(_current_user)],
) -> dict[str, object]:
    with connect() as connection:
        row = connection.execute(
            """
            SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
            FROM donations d JOIN users donor ON donor.id = d.donor_id
            LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id
            WHERE d.id = ?
            """,
            (donation_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Donation not found")
        if user["role"] != "admin" and not (
            user["role"] == "ngo" and user["id"] == row["accepted_ngo_id"]
        ):
            raise HTTPException(status_code=403, detail="Assigned NGO or staff access required")
        expected_status = "scheduled" if payload.status == "picked_up" else "picked_up"
        if row["status"] != ("accepted" if payload.status == "picked_up" else "picked_up"):
            raise HTTPException(
                status_code=409,
                detail=(
                    "Pickup must be scheduled before it can be marked picked up"
                    if payload.status == "picked_up"
                    else "Item must be picked up before it can be marked delivered"
                ),
            )
        pickup = connection.execute(
            "SELECT status FROM pickup_requests WHERE donation_id = ?",
            (donation_id,),
        ).fetchone()
        if not pickup or pickup["status"] != expected_status:
            raise HTTPException(status_code=409, detail="Pickup request is not at the expected stage")

        message = (
            "Item collected from the donor."
            if payload.status == "picked_up"
            else "Item delivered to the beneficiary."
        )
        if payload.note.strip():
            message += f" Note: {payload.note.strip()}"
        connection.execute(
            """
            UPDATE pickup_requests
            SET status = ?, updated_at = datetime('now')
            WHERE donation_id = ?
            """,
            (payload.status, donation_id),
        )
        connection.execute(
            "UPDATE donations SET status = ? WHERE id = ?",
            (payload.status, donation_id),
        )
        _record_donation_event(
            connection, donation_id, user["id"], payload.status, message
        )
        result = _donation_payload(connection, connection.execute(
            """
            SELECT d.*, donor.name AS donor_name, ngo.name AS ngo_name
            FROM donations d JOIN users donor ON donor.id = d.donor_id
            LEFT JOIN users ngo ON ngo.id = d.accepted_ngo_id
            WHERE d.id = ?
            """,
            (donation_id,),
        ).fetchone())
    return {"donation": result}


@app.post("/api/auth/otp")
def request_otp(payload: OtpRequest) -> dict[str, str]:
    identifier, email, phone = _normalize_identifier(payload.identifier)
    if not email:
        raise HTTPException(
            status_code=422,
            detail="Email verification is enabled; enter an email address",
        )
    try:
        mail_settings = smtp_settings()
    except ValueError as error:
        logger.error("Invalid SMTP configuration: %s", error)
        raise HTTPException(
            status_code=503, detail="Email delivery is not configured correctly"
        ) from error
    if mail_settings is None and os.getenv("APP_ENV", "development") != "development":
        raise HTTPException(
            status_code=503,
            detail="Email delivery is not configured for this deployment",
        )

    now = int(time.time())
    code = f"{secrets.randbelow(1_000_000):06d}"

    with connect() as connection:
        existing = connection.execute(
            "SELECT id FROM users WHERE email = ? OR phone = ?",
            (email or None, phone or None),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="An account already uses this contact")

        current = connection.execute(
            "SELECT last_sent_at FROM otp_codes WHERE identifier = ?", (identifier,)
        ).fetchone()
        if current and now - current["last_sent_at"] < 45:
            raise HTTPException(
                status_code=429, detail="Wait before requesting another code"
            )

    if mail_settings:
        try:
            send_otp_email(mail_settings, email, code)
        except (OSError, smtplib.SMTPException) as error:
            logger.exception("Could not send verification email to %s", email)
            raise HTTPException(
                status_code=502,
                detail="Could not deliver the verification email. Check SMTP settings and try again.",
            ) from error

    with connect() as connection:
        connection.execute(
            """
            INSERT INTO otp_codes(identifier, code_hash, expires_at, attempts, last_sent_at)
            VALUES (?, ?, ?, 0, ?)
            ON CONFLICT(identifier) DO UPDATE SET
                code_hash = excluded.code_hash,
                expires_at = excluded.expires_at,
                attempts = 0,
                last_sent_at = excluded.last_sent_at
            """,
            (identifier, hash_secret(f"otp:{identifier}:{code}"), now + 600, now),
        )

    if mail_settings:
        result = {"message": "Verification email sent", "delivery": "email"}
    else:
        logger.info("Development verification code for %s: %s", identifier, code)
        result = {"message": "Verification code ready", "delivery": "development"}
    if not mail_settings and os.getenv("EXPOSE_OTP") == "true":
        result["development_code"] = code
    return result


@app.post("/api/auth/otp/verify", status_code=201)
def verify_otp(payload: OtpVerification) -> dict[str, object]:
    identifier, email, phone = _normalize_identifier(payload.identifier)
    now = int(time.time())
    failure: tuple[int, str] | None = None
    user: sqlite3.Row | None = None
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        otp = connection.execute(
            "SELECT * FROM otp_codes WHERE identifier = ?", (identifier,)
        ).fetchone()
        if not otp or otp["expires_at"] <= now:
            connection.execute(
                "DELETE FROM otp_codes WHERE identifier = ?", (identifier,)
            )
            failure = (400, "Code is invalid or expired")
        elif otp["attempts"] >= 5:
            connection.execute(
                "DELETE FROM otp_codes WHERE identifier = ?", (identifier,)
            )
            failure = (429, "Too many incorrect code attempts")
        elif not secrets.compare_digest(
            hash_secret(f"otp:{identifier}:{payload.code}"), otp["code_hash"]
        ):
            connection.execute(
                "UPDATE otp_codes SET attempts = attempts + 1 WHERE identifier = ?",
                (identifier,),
            )
            failure = (400, "Code is invalid or expired")
        else:
            try:
                cursor = connection.execute(
                    """
                    INSERT INTO users(role, name, email, phone, password_hash, status)
                    VALUES ('user', ?, ?, ?, ?, 'active')
                    """,
                    (
                        _clean_name(payload.name),
                        email or None,
                        phone or None,
                        hash_password(payload.password),
                    ),
                )
            except sqlite3.IntegrityError:
                failure = (409, "An account already uses this contact")
            else:
                connection.execute(
                    "DELETE FROM otp_codes WHERE identifier = ?", (identifier,)
                )
                user = connection.execute(
                    "SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)
                ).fetchone()
    if failure:
        raise HTTPException(status_code=failure[0], detail=failure[1])
    if user is None:
        raise HTTPException(status_code=500, detail="Could not create the account")
    return _session_response(user)


@app.post("/api/auth/invite/{role}", status_code=201)
def register_invited_account(
    role: Literal["ngo", "admin"], payload: InviteRegistration
) -> dict[str, object]:
    identifier, email, _ = _normalize_identifier(payload.email)
    if not email:
        raise HTTPException(status_code=422, detail="A valid email address is required")
    if role == "ngo" and not (payload.registration_number or "").strip():
        raise HTTPException(status_code=422, detail="NGO registration number is required")

    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        key_hash = hash_secret(payload.access_key)
        match = connection.execute(
            """
            SELECT key_hash FROM invite_keys
            WHERE role = ? AND key_hash = ? AND used_at IS NULL
            """,
            (role, key_hash),
        ).fetchone()
        if not match:
            raise HTTPException(status_code=403, detail="Invalid or already-used access key")
        status_value = "pending" if role == "ngo" else "active"
        try:
            cursor = connection.execute(
                """
                INSERT INTO users(
                    role, name, email, registration_number, password_hash, status
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    role,
                    _clean_name(payload.name),
                    identifier,
                    (payload.registration_number or "").strip() or None,
                    hash_password(payload.password),
                    status_value,
                ),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="An account already uses this email") from error
        connection.execute(
            "UPDATE invite_keys SET used_at = datetime('now') WHERE key_hash = ?",
            (match["key_hash"],),
        )
        user = connection.execute(
            "SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
    return {
        "user": _user_payload(user),
        "message": (
            "NGO application submitted for staff verification"
            if role == "ngo"
            else "Staff account activated"
        ),
    }


@app.post("/api/auth/signin")
def sign_in(payload: SignIn) -> dict[str, object]:
    identifier, email, phone = _normalize_identifier(payload.identifier)
    if not _demo_accounts_enabled() and any(
        payload.role == role and email == demo_email
        for role, _, demo_email in DEMO_ACCOUNTS
    ):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    with connect() as connection:
        user = connection.execute(
            """
            SELECT * FROM users
            WHERE role = ? AND (email = ? OR phone = ?)
            """,
            (payload.role, email or None, phone or None),
        ).fetchone()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    if user["status"] == "pending":
        raise HTTPException(status_code=403, detail="Your NGO application is awaiting staff verification")
    if user["status"] != "active":
        raise HTTPException(status_code=403, detail="This account is not active")
    return _session_response(user)


@app.get("/api/auth/me")
def get_me(user: Annotated[sqlite3.Row, Depends(_current_user)]) -> dict[str, object]:
    return {"user": _user_payload(user)}


@app.get("/api/admin/ngo-applications")
def list_ngo_applications(
    _: Annotated[sqlite3.Row, Depends(_require_admin)],
) -> dict[str, list[dict[str, object]]]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT id, role, name, email, registration_number, created_at
            FROM users WHERE role = 'ngo' AND status = 'pending'
            ORDER BY created_at
            """
        ).fetchall()
    return {"applications": [dict(row) for row in rows]}


@app.post("/api/admin/ngo-applications/{user_id}/decision")
def decide_ngo_application(
    user_id: int,
    payload: ApplicationDecision,
    _: Annotated[sqlite3.Row, Depends(_require_admin)],
) -> dict[str, object]:
    with connect() as connection:
        cursor = connection.execute(
            """
            UPDATE users SET status = ?
            WHERE id = ? AND role = 'ngo' AND status = 'pending'
            """,
            (payload.status, user_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Pending NGO application not found")
        user = connection.execute(
            "SELECT * FROM users WHERE id = ?", (user_id,)
        ).fetchone()
    return {"user": _user_payload(user)}


def _session_response(user: sqlite3.Row) -> dict[str, object]:
    return {
        "access_token": create_access_token(user["id"], user["role"]),
        "token_type": "bearer",
        "user": _user_payload(user),
    }
