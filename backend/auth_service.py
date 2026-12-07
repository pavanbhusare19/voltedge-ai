import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import time
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from functools import wraps
from typing import Any, Callable

from flask import g, jsonify, request

from database import get_connection

try:
    from argon2 import PasswordHasher
    from argon2.exceptions import VerifyMismatchError

    _ARGON2_HASHER = PasswordHasher()
except ImportError:
    _ARGON2_HASHER = None

try:
    import bcrypt as _bcrypt_lib
except ImportError:
    _bcrypt_lib = None

USER_ROLES = ("Super Admin", "Station Admin", "Operator", "Customer")
CURRENCY_CONFIG = {
    "code": "USD",
    "symbol": "$",
    "locale": "en-US",
    "decimals": 2,
    "storageBaseline": "NATIVE_USD",
}

_SESSION_KEY = os.environ.get("SESSION_SECRET", "").strip() or secrets.token_hex(32)
_STANDARD_TTL_SECONDS = 24 * 60 * 60
_REMEMBER_TTL_SECONDS = 30 * 24 * 60 * 60
_RESET_TTL_MINUTES = 15
_REVOKED_JTIS: set[str] = set()


def normalize_email(raw: str) -> str:
    return (raw or "").strip().lower()


def is_valid_email(raw: str) -> bool:
    email = normalize_email(raw)
    return bool(re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email)) and len(email) <= 254


def is_valid_mobile(raw: str) -> bool:
    return bool(re.match(r"^\+?[0-9\s\-().]{7,20}$", (raw or "").strip()))


def validate_password_strength(password: str) -> tuple[bool, str | None]:
    if not isinstance(password, str) or len(password) < 8:
        return False, "Password must be at least 8 characters long."
    if len(password) > 128:
        return False, "Password must not exceed 128 characters."
    if not re.search(r"[A-Z]", password) or not re.search(r"[a-z]", password) or not re.search(r"[0-9]", password):
        return False, "Password must include uppercase, lowercase, and numeric characters."
    return True, None


def hash_password(password: str) -> str:
    if _bcrypt_lib is not None:
        return _bcrypt_lib.hashpw(password.encode("utf-8"), _bcrypt_lib.gensalt(rounds=12)).decode("utf-8")
    if _ARGON2_HASHER is not None:
        return _ARGON2_HASHER.hash(password)
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return f"{salt}:{digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash:
        return False
    if stored_hash.startswith("$argon2") and _ARGON2_HASHER is not None:
        try:
            return _ARGON2_HASHER.verify(stored_hash, password)
        except VerifyMismatchError:
            return False
    if stored_hash.startswith(("$2a$", "$2b$", "$2y$")) and _bcrypt_lib is not None:
        return _bcrypt_lib.checkpw(password.encode("utf-8"), stored_hash.encode("utf-8"))
    if ":" in stored_hash:
        salt, expected_hex = stored_hash.split(":", 1)
        try:
            expected_bytes = bytes.fromhex(expected_hex)
            actual = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
            return hmac.compare_digest(actual, expected_bytes)
        except ValueError:
            return False
    return False


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode(text + pad)


def issue_user_token(user: dict[str, Any], remember_me: bool = False) -> tuple[str, str, int]:
    now_sec = int(time.time())
    ttl = _REMEMBER_TTL_SECONDS if remember_me else _STANDARD_TTL_SECONDS
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "iat": now_sec,
        "exp": now_sec + ttl,
        "jti": secrets.token_hex(12),
    }
    encoded = _b64u_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64u_encode(hmac.new(_SESSION_KEY.encode("utf-8"), encoded.encode("utf-8"), hashlib.sha256).digest())
    expires_iso = datetime.fromtimestamp(payload["exp"], tz=timezone.utc).isoformat()
    return f"{encoded}.{sig}", expires_iso, ttl


def verify_user_token(token: str) -> dict[str, Any] | None:
    if "." not in token:
        return None
    encoded, sig = token.split(".", 1)
    expected_sig = hmac.new(_SESSION_KEY.encode("utf-8"), encoded.encode("utf-8"), hashlib.sha256).digest()
    try:
        actual_sig = _b64u_decode(sig)
    except Exception:
        return None
    if not hmac.compare_digest(expected_sig, actual_sig):
        return None
    try:
        payload = json.loads(_b64u_decode(encoded).decode("utf-8"))
    except Exception:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    if payload.get("jti") in _REVOKED_JTIS:
        return None
    if payload.get("role") not in USER_ROLES:
        return None
    return payload


def revoke_token(token: str) -> None:
    payload = verify_user_token(token)
    if payload and payload.get("jti"):
        _REVOKED_JTIS.add(str(payload["jti"]))


def sanitize_public_user(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "mobileNumber": row.get("mobile_number", ""),
        "role": row["role"],
        "stationScope": row.get("station_scope", ""),
        "authProvider": row.get("auth_provider", "local"),
        "avatarUrl": row.get("avatar_url"),
        "emailVerified": bool(row.get("email_verified", 0)),
        "lastLoginAt": row.get("last_login_at"),
        "createdAt": row.get("created_at"),
    }


def is_email_configured() -> bool:
    return bool(
        os.environ.get("SMTP_HOST", "").strip()
        and os.environ.get("SMTP_USER", "").strip()
        and os.environ.get("SMTP_PASS", "").strip()
    )


def send_reset_email(to_email: str, to_name: str, reset_link: str, expires_minutes: int) -> bool:
    if not is_email_configured():
        return False
    host = os.environ["SMTP_HOST"].strip()
    port = int(os.environ.get("SMTP_PORT", "587") or 587)
    user = os.environ["SMTP_USER"].strip()
    password = os.environ["SMTP_PASS"].strip()
    sender = os.environ.get("SMTP_FROM", "").strip() or f"VoltEdge AI Security <{user}>"

    msg = EmailMessage()
    msg["Subject"] = "Reset Your VoltEdge AI Password"
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(
        f"Hello {to_name},\n\n"
        f"A password reset was requested for your VoltEdge AI account.\n"
        f"Open this link within {expires_minutes} minutes:\n{reset_link}\n\n"
        "If you did not request this, you can safely ignore this message.\n"
    )

    use_ssl = os.environ.get("SMTP_SECURE", "false").lower() == "true" or port == 465
    if use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=10) as smtp:
            smtp.login(user, password)
            smtp.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=10) as smtp:
            smtp.starttls()
            smtp.login(user, password)
            smtp.send_message(msg)
    return True


def verify_google_id_token_backend(credential: str) -> dict[str, Any]:
    client_id = (os.environ.get("GOOGLE_CLIENT_ID") or os.environ.get("VITE_GOOGLE_CLIENT_ID") or "").strip()
    if not client_id:
        raise ValueError("Google OAuth is not configured on the server.")
    try:
        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token as google_id_token

        id_info = google_id_token.verify_oauth2_token(
            credential, google_requests.Request(), client_id
        )
    except ImportError as exc:
        raise ValueError("google-auth library is unavailable.") from exc

    if id_info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Invalid Google token issuer.")
    if not id_info.get("email_verified"):
        raise ValueError("Google email address is not verified.")
    return {
        "sub": str(id_info["sub"]),
        "email": normalize_email(str(id_info["email"])),
        "name": str(id_info.get("name") or id_info["email"].split("@")[0]),
        "picture": id_info.get("picture"),
    }


def extract_bearer_from_request() -> str | None:
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


def require_auth(fn: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        token = extract_bearer_from_request()
        if not token:
            return jsonify({"error": "Authentication required."}), 401
        payload = verify_user_token(token)
        if not payload:
            return jsonify({"error": "Invalid or expired session."}), 401
        conn = get_connection()
        try:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (payload["sub"],)).fetchone()
            if row:
                payload["role"] = row["role"]
                payload["email"] = row["email"]
                payload["name"] = row["name"]
        finally:
            conn.close()
        g.auth_user = payload
        return fn(*args, **kwargs)

    return wrapper


def require_roles(*allowed_roles: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(fn)
        @require_auth
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            user = getattr(g, "auth_user", None)
            if not user or user.get("role") not in allowed_roles:
                return jsonify({"error": f"Requires {' or '.join(allowed_roles)} access."}), 403
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def create_password_reset_entry(email: str) -> dict[str, Any] | None:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = ?", (normalize_email(email),)
        ).fetchone()
        if not row:
            return None
        raw_token = secrets.token_hex(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        now = datetime.now(timezone.utc)
        expires = now + timedelta(minutes=_RESET_TTL_MINUTES)
        token_id = f"RST-{int(time.time()) % 100000}{secrets.randbelow(89) + 10}"

        conn.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            (now.isoformat(), row["id"]),
        )
        conn.execute(
            "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
            (token_id, row["id"], token_hash, expires.isoformat(), now.isoformat()),
        )
        conn.commit()
        return {"user": dict(row), "rawToken": raw_token, "expiresMinutes": _RESET_TTL_MINUTES}
    finally:
        conn.close()


def validate_reset_entry(raw_token: str) -> dict[str, Any] | None:
    if not raw_token or not re.match(r"^[a-f0-9]{32,128}$", raw_token.strip(), re.I):
        return None
    token_hash = hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM password_reset_tokens WHERE token_hash = ?", (token_hash,)
        ).fetchone()
        if not row or row["used_at"] is not None:
            return None
        if datetime.fromisoformat(row["expires_at"]) <= datetime.now(timezone.utc):
            return None
        return dict(row)
    finally:
        conn.close()


def consume_reset_entry(raw_token: str, new_password: str) -> bool:
    entry = validate_reset_entry(raw_token)
    if not entry:
        return False
    now_iso = datetime.now(timezone.utc).isoformat()
    new_hash = hash_password(new_password)
    conn = get_connection()
    try:
        cur = conn.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL",
            (now_iso, entry["id"]),
        )
        if cur.rowcount == 0:
            conn.rollback()
            return False
        conn.execute(
            "UPDATE users SET password_hash = ?, auth_provider = CASE WHEN google_sub IS NOT NULL THEN 'local+google' ELSE 'local' END WHERE id = ?",
            (new_hash, entry["user_id"]),
        )
        conn.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            (now_iso, entry["user_id"]),
        )
        conn.commit()
        return True
    finally:
        conn.close()
