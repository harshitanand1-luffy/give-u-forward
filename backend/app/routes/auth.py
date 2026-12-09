"""Auth routes: OTP signup, invite registration, sign-in, current user."""

import logging
import os
import re
import secrets
import smtplib
import sqlite3
import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import connect
from app.email import send_otp_email, smtp_settings
from app.schemas import InviteRegistration, OtpRequest, OtpVerification, SignIn
from app.security import create_access_token, hash_password, hash_secret, verify_password

logger = logging.getLogger("giveuforward.auth")
router = APIRouter(prefix="/api/auth", tags=["auth"])

DEMO_PASSWORD = "GiveForwardDemo2026!"
DEMO_ACCOUNTS = (
    ("user", "Demo User", "demo.user@example.com"),
    ("ngo", "Demo NGO", "demo.ngo@example.com"),
    ("admin", "Demo Staff", "demo.staff@example.com"),
)


def demo_accounts_enabled() -> bool:
    return (
        os.getenv("APP_ENV", "development") == "development"
        and os.getenv("ENABLE_DEMO_ACCOUNTS", "").lower() == "true"
    )


def normalize_identifier(value: str) -> tuple[str, str, str]:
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


def clean_name(name: str) -> str:
    cleaned = " ".join(name.split())
    if not cleaned:
        raise HTTPException(status_code=422, detail="Name is required")
    return cleaned


def user_payload(row: sqlite3.Row) -> dict[str, object]:
    return {
        "id": row["id"], "role": row["role"], "name": row["name"],
        "email": row["email"], "phone": row["phone"], "status": row["status"],
    }


def session_response(user: sqlite3.Row) -> dict[str, object]:
    return {
        "access_token": create_access_token(user["id"], user["role"]),
        "token_type": "bearer",
        "user": user_payload(user),
    }


@router.post("/otp")
def request_otp(payload: OtpRequest) -> dict[str, str]:
    identifier, email, phone = normalize_identifier(payload.identifier)
    if not email:
        raise HTTPException(status_code=422, detail="Email verification is enabled; enter an email address")
    try:
        mail_settings = smtp_settings()
    except ValueError as error:
        logger.error("Invalid SMTP configuration: %s", error)
        raise HTTPException(status_code=503, detail="Email delivery is not configured correctly") from error
    if mail_settings is None and os.getenv("APP_ENV", "development") != "development":
        raise HTTPException(status_code=503, detail="Email delivery is not configured for this deployment")

    now = int(time.time())
    code = f"{secrets.randbelow(1_000_000):06d}"

    with connect() as conn:
        if conn.execute("SELECT id FROM users WHERE email = ? OR phone = ?", (email or None, phone or None)).fetchone():
            raise HTTPException(status_code=409, detail="An account already uses this contact")
        current = conn.execute("SELECT last_sent_at FROM otp_codes WHERE identifier = ?", (identifier,)).fetchone()
        if current and now - current["last_sent_at"] < 45:
            raise HTTPException(status_code=429, detail="Wait before requesting another code")

    if mail_settings:
        try:
            send_otp_email(mail_settings, email, code)
        except (OSError, smtplib.SMTPException) as error:
            logger.exception("Could not send verification email to %s", email)
            raise HTTPException(
                status_code=502, detail="Could not deliver the verification email. Check SMTP settings and try again.",
            ) from error

    with connect() as conn:
        conn.execute(
            """INSERT INTO otp_codes(identifier, code_hash, expires_at, attempts, last_sent_at)
               VALUES (?, ?, ?, 0, ?)
               ON CONFLICT(identifier) DO UPDATE SET
                 code_hash=excluded.code_hash, expires_at=excluded.expires_at,
                 attempts=0, last_sent_at=excluded.last_sent_at""",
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


@router.post("/otp/verify", status_code=201)
def verify_otp(payload: OtpVerification) -> dict[str, object]:
    identifier, email, phone = normalize_identifier(payload.identifier)
    now = int(time.time())
    failure: tuple[int, str] | None = None
    user: sqlite3.Row | None = None
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        otp = conn.execute("SELECT * FROM otp_codes WHERE identifier = ?", (identifier,)).fetchone()
        if not otp or otp["expires_at"] <= now:
            conn.execute("DELETE FROM otp_codes WHERE identifier = ?", (identifier,))
            failure = (400, "Code is invalid or expired")
        elif otp["attempts"] >= 5:
            conn.execute("DELETE FROM otp_codes WHERE identifier = ?", (identifier,))
            failure = (429, "Too many incorrect code attempts")
        elif not secrets.compare_digest(hash_secret(f"otp:{identifier}:{payload.code}"), otp["code_hash"]):
            conn.execute("UPDATE otp_codes SET attempts = attempts + 1 WHERE identifier = ?", (identifier,))
            failure = (400, "Code is invalid or expired")
        else:
            try:
                cursor = conn.execute(
                    """INSERT INTO users(role, name, email, phone, password_hash, status)
                       VALUES ('user', ?, ?, ?, ?, 'active')""",
                    (clean_name(payload.name), email or None, phone or None, hash_password(payload.password)),
                )
            except sqlite3.IntegrityError:
                failure = (409, "An account already uses this contact")
            else:
                conn.execute("DELETE FROM otp_codes WHERE identifier = ?", (identifier,))
                user = conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
    if failure:
        raise HTTPException(status_code=failure[0], detail=failure[1])
    if user is None:
        raise HTTPException(status_code=500, detail="Could not create the account")
    return session_response(user)


@router.post("/invite/{role}", status_code=201)
def register_invited_account(role: Literal["ngo", "admin"], payload: InviteRegistration) -> dict[str, object]:
    identifier, email, _ = normalize_identifier(payload.email)
    if not email:
        raise HTTPException(status_code=422, detail="A valid email address is required")
    if role == "ngo" and not (payload.registration_number or "").strip():
        raise HTTPException(status_code=422, detail="NGO registration number is required")

    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        key_hash = hash_secret(payload.access_key)
        match = conn.execute(
            "SELECT key_hash FROM invite_keys WHERE role = ? AND key_hash = ? AND used_at IS NULL",
            (role, key_hash),
        ).fetchone()
        if not match:
            raise HTTPException(status_code=403, detail="Invalid or already-used access key")
        status_value = "pending" if role == "ngo" else "active"
        try:
            cursor = conn.execute(
                """INSERT INTO users(role, name, email, registration_number, password_hash, status)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (role, clean_name(payload.name), identifier,
                 (payload.registration_number or "").strip() or None, hash_password(payload.password), status_value),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="An account already uses this email") from error
        conn.execute("UPDATE invite_keys SET used_at = datetime('now') WHERE key_hash = ?", (match["key_hash"],))
        user = conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return {
        "user": user_payload(user),
        "message": "NGO application submitted for staff verification" if role == "ngo" else "Staff account activated",
    }


@router.post("/signin")
def sign_in(payload: SignIn) -> dict[str, object]:
    identifier, email, phone = normalize_identifier(payload.identifier)
    if not demo_accounts_enabled() and any(
        payload.role == role and email == demo_email for role, _, demo_email in DEMO_ACCOUNTS
    ):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    with connect() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE role = ? AND (email = ? OR phone = ?)",
            (payload.role, email or None, phone or None),
        ).fetchone()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    if user["status"] == "pending":
        raise HTTPException(status_code=403, detail="Your NGO application is awaiting staff verification")
    if user["status"] != "active":
        raise HTTPException(status_code=403, detail="This account is not active")
    return session_response(user)


def _current_user(authorization: Annotated[str | None, __import__("fastapi").Header()] = None) -> sqlite3.Row:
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


@router.get("/me")
def get_me(user: Annotated[sqlite3.Row, Depends(_current_user)]) -> dict[str, object]:
    return {"user": user_payload(user)}
