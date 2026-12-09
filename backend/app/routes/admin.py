"""Admin routes: NGO application review."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.database import connect
from app.routes.auth import user_payload
from app.schemas import ApplicationDecision

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _require_admin(
    authorization: Annotated[str | None, __import__("fastapi").Header()] = None,
) -> sqlite3.Row:
    from app.security import read_access_token
    scheme, _, token = (authorization or "").partition(" ")
    claims = read_access_token(token) if scheme.lower() == "bearer" else None
    if not claims:
        raise HTTPException(status_code=401, detail="Authentication required",
                            headers={"WWW-Authenticate": "Bearer"})
    with connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (claims.get("sub"),)).fetchone()
    if not user or user["status"] != "active":
        raise HTTPException(status_code=401, detail="Account is not active")
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Staff access required")
    return user


@router.get("/ngo-applications")
def list_ngo_applications(_: Annotated[sqlite3.Row, Depends(_require_admin)]) -> dict:
    with connect() as conn:
        rows = conn.execute(
            """SELECT id, role, name, email, registration_number, created_at
               FROM users WHERE role = 'ngo' AND status = 'pending' ORDER BY created_at"""
        ).fetchall()
    return {"applications": [dict(row) for row in rows]}


@router.post("/ngo-applications/{user_id}/decision")
def decide_ngo_application(
    user_id: int, payload: ApplicationDecision,
    _: Annotated[sqlite3.Row, Depends(_require_admin)],
) -> dict:
    with connect() as conn:
        cursor = conn.execute(
            "UPDATE users SET status = ? WHERE id = ? AND role = 'ngo' AND status = 'pending'",
            (payload.status, user_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Pending NGO application not found")
        user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return {"user": user_payload(user)}
