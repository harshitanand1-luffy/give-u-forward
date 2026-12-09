import base64
import binascii
import hashlib
import hmac
import json
import os
import secrets
import time


PASSWORD_ITERATIONS = 310_000
TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 7


def secret_key() -> bytes:
    value = os.getenv("SECRET_KEY")
    if not value:
        if os.getenv("APP_ENV", "development") == "production":
            raise RuntimeError("SECRET_KEY must be configured in production")
        from app.database import database_path

        key_path = database_path().parent / ".secret_key"
        key_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            descriptor = os.open(key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            value = key_path.read_text(encoding="utf-8").strip()
        else:
            value = secrets.token_hex(32)
            with os.fdopen(descriptor, "w", encoding="utf-8") as key_file:
                key_file.write(value)
    return value.encode()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, PASSWORD_ITERATIONS
    )
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iterations, salt, digest = stored_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        calculated = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt), int(iterations)
        )
        return hmac.compare_digest(calculated.hex(), digest)
    except (ValueError, TypeError):
        return False


def hash_secret(value: str) -> str:
    return hmac.new(secret_key(), value.encode(), hashlib.sha256).hexdigest()


def create_access_token(user_id: int, role: str) -> str:
    now = int(time.time())
    header = _encode({"alg": "HS256", "typ": "JWT"})
    payload = _encode(
        {
            "sub": str(user_id),
            "role": role,
            "iat": now,
            "exp": now + TOKEN_LIFETIME_SECONDS,
        }
    )
    signing_input = f"{header}.{payload}"
    signature = hmac.new(
        secret_key(), signing_input.encode(), hashlib.sha256
    ).digest()
    return f"{signing_input}.{_base64url(signature)}"


def read_access_token(token: str) -> dict[str, object] | None:
    try:
        encoded_header, payload, signature = token.split(".")
        expected = hmac.new(
            secret_key(), f"{encoded_header}.{payload}".encode(), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_base64url(expected), signature):
            return None
        header = json.loads(_base64url_decode(encoded_header))
        claims = json.loads(_base64url_decode(payload))
        if (
            not isinstance(header, dict)
            or not isinstance(claims, dict)
            or header.get("alg") != "HS256"
            or int(claims["exp"]) <= int(time.time())
        ):
            return None
        return claims
    except (
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        UnicodeDecodeError,
        binascii.Error,
        json.JSONDecodeError,
    ):
        return None


def _encode(value: dict[str, object]) -> str:
    return _base64url(json.dumps(value, separators=(",", ":")).encode())


def _base64url(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode()


def _base64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
