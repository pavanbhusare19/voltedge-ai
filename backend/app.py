import os
import secrets
from datetime import datetime, timezone
from urllib.parse import urlparse
from dotenv import load_dotenv
from flask import Flask, g, jsonify, request
from flask_cors import CORS

from ai_engine import compute_edge_ai_optimization
from auth_service import (
    CURRENCY_CONFIG,
    USER_ROLES,
    consume_reset_entry,
    create_password_reset_entry,
    extract_bearer_from_request,
    hash_password,
    is_email_configured,
    is_valid_email,
    is_valid_mobile,
    issue_user_token,
    normalize_email,
    require_auth,
    require_roles,
    revoke_token,
    sanitize_public_user,
    send_reset_email,
    validate_password_strength,
    validate_reset_entry,
    verify_google_id_token_backend,
    verify_password,
    verify_user_token,
)
from database import get_connection, init_db

load_dotenv()

app = Flask(__name__)


def _parse_allowed_origins() -> list[str]:
    origins: list[str] = [
        "https://localhost",
        "http://localhost",
        "capacitor://localhost",
    ]
    raw = ",".join(
        [
            os.environ.get("CORS_ALLOWED_ORIGINS", ""),
            os.environ.get("APP_URL", ""),
        ]
    )
    for item in raw.split(","):
        cleaned = item.strip().rstrip("/")
        if not cleaned:
            continue
        parsed = urlparse(cleaned)
        if parsed.scheme in ("http", "https", "capacitor") and parsed.netloc:
            origins.append(f"{parsed.scheme}://{parsed.netloc}")
    if os.environ.get("NODE_ENV") != "production" and os.environ.get("FLASK_ENV") != "production":
        origins.extend(["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"])
    return list(dict.fromkeys(origins))


_ALLOWED_ORIGINS = _parse_allowed_origins()
if _ALLOWED_ORIGINS:
    CORS(app, resources={r"/api/*": {"origins": _ALLOWED_ORIGINS}}, supports_credentials=True)

init_db()


@app.after_request
def apply_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


def _get_setting(conn, key: str, fallback: str) -> str:
    row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else fallback


def _set_setting(conn, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )


def _get_auth_mode(conn) -> str:
    if os.environ.get("ADMIN_PASSCODE", "").strip():
        return "env"
    has_super = conn.execute(
        "SELECT id FROM users WHERE role = 'Super Admin' AND password_hash IS NOT NULL LIMIT 1"
    ).fetchone()
    if has_super:
        return "claimed"
    return "unclaimed"


@app.get("/api/health")
def health():
    conn = get_connection()
    try:
        mode = _get_setting(conn, "telemetry_mode", "Simulated Hardware Mode")
        return jsonify({"status": "ok", "engine": "flask+sqlite", "telemetryMode": mode})
    finally:
        conn.close()


@app.get("/api/auth/status")
def auth_status():
    conn = get_connection()
    try:
        mode = _get_auth_mode(conn)
        token = extract_bearer_from_request()
        verified = verify_user_token(token) if token else None
        google_client_id = (
            os.environ.get("GOOGLE_CLIENT_ID") or os.environ.get("VITE_GOOGLE_CLIENT_ID") or ""
        ).strip()
        operator = None
        if verified:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (verified["sub"],)).fetchone()
            if row:
                operator = {
                    "id": row["id"],
                    "name": row["name"],
                    "email": row["email"],
                    "role": row["role"],
                    "avatarUrl": row["avatar_url"],
                }
        return jsonify(
            {
                "configured": mode != "unclaimed",
                "mode": mode,
                "authenticated": bool(operator),
                "googleClientId": google_client_id,
                "googleConfigured": bool(google_client_id),
                "emailConfigured": is_email_configured(),
                "currency": CURRENCY_CONFIG,
                "operator": operator,
            }
        )
    finally:
        conn.close()


@app.post("/api/auth/register")
def register_account():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = normalize_email(str(data.get("email", "")))
    mobile = str(data.get("mobileNumber", "")).strip()
    password = data.get("password", "")
    confirm = data.get("confirmPassword", "")
    terms = data.get("termsAccepted")

    if len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if not is_valid_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if not is_valid_mobile(mobile):
        return jsonify({"error": "Please enter a valid mobile number."}), 400
    if terms is not True:
        return jsonify({"error": "You must accept the Terms and Conditions."}), 400
    if not isinstance(password, str) or password != confirm:
        return jsonify({"error": "Password and Confirm Password do not match."}), 400
    ok, err = validate_password_strength(password)
    if not ok:
        return jsonify({"error": err}), 400

    conn = get_connection()
    try:
        exists = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email,)).fetchone()
        if exists:
            return jsonify({"error": "An account with this email address already exists."}), 409

        user_id = f"USR-{int(datetime.now().timestamp()) % 1000000}{secrets.randbelow(89) + 10}"
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """INSERT INTO users (id, name, email, mobile_number, password_hash, auth_provider, email_verified, role, station_scope, last_login_at, created_at)
               VALUES (?, ?, ?, ?, ?, 'local', 0, 'Customer', 'Self-Service', ?, ?)""",
            (user_id, name, email, mobile, hash_password(password), now_iso, now_iso),
        )
        conn.commit()
        user_row = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())
        token, expires_at, _ttl = issue_user_token(user_row, False)
        return (
            jsonify(
                {
                    "token": token,
                    "expiresAt": expires_at,
                    "user": sanitize_public_user(user_row),
                    "operator": {
                        "id": user_row["id"],
                        "name": user_row["name"],
                        "email": user_row["email"],
                        "role": user_row["role"],
                        "avatarUrl": user_row.get("avatar_url"),
                    },
                }
            ),
            201,
        )
    finally:
        conn.close()


@app.post("/api/auth/login")
def login_account():
    data = request.get_json(silent=True) or {}
    email = normalize_email(str(data.get("email", "")))
    password = str(data.get("password") or data.get("passcode") or "")
    remember = bool(data.get("rememberMe", False))

    if not is_valid_email(email) or not password:
        return jsonify({"error": "Valid email and password are required."}), 400

    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (email,)).fetchone()
        if not row or not row["password_hash"] or not verify_password(password, row["password_hash"]):
            return jsonify({"error": "Invalid email address or password."}), 401

        conn.execute(
            "UPDATE users SET last_login_at = ? WHERE id = ?",
            (datetime.now(timezone.utc).isoformat(), row["id"]),
        )
        conn.commit()
        user_dict = dict(row)
        token, expires_at, _ttl = issue_user_token(user_dict, remember)
        return jsonify(
            {
                "token": token,
                "expiresAt": expires_at,
                "user": sanitize_public_user(user_dict),
                "operator": {
                    "id": user_dict["id"],
                    "name": user_dict["name"],
                    "email": user_dict["email"],
                    "role": user_dict["role"],
                    "avatarUrl": user_dict.get("avatar_url"),
                },
            }
        )
    finally:
        conn.close()


@app.post("/api/auth/google")
def google_login():
    data = request.get_json(silent=True) or {}
    credential = str(data.get("credential", "")).strip()
    remember = bool(data.get("rememberMe", False))
    if not credential:
        return jsonify({"error": "Missing Google ID token credential."}), 400
    try:
        profile = verify_google_id_token_backend(credential)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 401

    conn = get_connection()
    try:
        now_iso = datetime.now(timezone.utc).isoformat()
        existing = conn.execute(
            "SELECT * FROM users WHERE google_sub = ? OR LOWER(email) = ? LIMIT 1",
            (profile["sub"], profile["email"]),
        ).fetchone()
        if existing:
            next_provider = "local+google" if existing["password_hash"] else "google"
            conn.execute(
                "UPDATE users SET google_sub = ?, auth_provider = ?, avatar_url = ?, email_verified = 1, last_login_at = ? WHERE id = ?",
                (profile["sub"], next_provider, profile["picture"], now_iso, existing["id"]),
            )
            user_id = existing["id"]
        else:
            user_id = f"USR-{int(datetime.now().timestamp()) % 1000000}{secrets.randbelow(89) + 10}"
            conn.execute(
                """INSERT INTO users (id, name, email, mobile_number, password_hash, google_sub, auth_provider, avatar_url, email_verified, role, station_scope, last_login_at, created_at)
                   VALUES (?, ?, ?, '', NULL, ?, 'google', ?, 1, 'Customer', 'Self-Service', ?, ?)""",
                (user_id, profile["name"], profile["email"], profile["sub"], profile["picture"], now_iso, now_iso),
            )
        conn.commit()
        user_dict = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())
        token, expires_at, _ttl = issue_user_token(user_dict, remember)
        return jsonify(
            {
                "token": token,
                "expiresAt": expires_at,
                "user": sanitize_public_user(user_dict),
                "operator": {
                    "id": user_dict["id"],
                    "name": user_dict["name"],
                    "email": user_dict["email"],
                    "role": user_dict["role"],
                    "avatarUrl": user_dict.get("avatar_url"),
                },
            }
        )
    finally:
        conn.close()


@app.post("/api/auth/forgot-password")
def forgot_password():
    data = request.get_json(silent=True) or {}
    email = normalize_email(str(data.get("email", "")))
    if not is_valid_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    created = create_password_reset_entry(email)
    configured = is_email_configured()
    if created and configured:
        base_url = (os.environ.get("APP_URL") or request.host_url).rstrip("/")
        link = f"{base_url}/?reset_token={created['rawToken']}"
        send_reset_email(created["user"]["email"], created["user"]["name"], link, created["expiresMinutes"])
    return jsonify(
        {
            "requested": True,
            "emailConfigured": configured,
            "message": "If an account matches that email address, password reset instructions have been sent.",
        }
    )


@app.get("/api/auth/reset-password/validate")
def validate_reset_password():
    token = request.args.get("token", "")
    return jsonify({"valid": bool(validate_reset_entry(token))})


@app.post("/api/auth/reset-password")
def reset_password():
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", "")).strip()
    password = data.get("password", "")
    confirm = data.get("confirmPassword", "")
    if not token:
        return jsonify({"error": "Password reset token is required."}), 400
    if not isinstance(password, str) or password != confirm:
        return jsonify({"error": "New password and confirmation do not match."}), 400
    ok, err = validate_password_strength(password)
    if not ok:
        return jsonify({"error": err}), 400
    if not consume_reset_entry(token, password):
        return jsonify({"error": "This password reset link is invalid or has expired."}), 400
    return jsonify({"reset": True, "message": "Password updated securely."})


@app.post("/api/auth/logout")
def logout_account():
    token = extract_bearer_from_request()
    if token:
        revoke_token(token)
    return jsonify({"signedOut": True})


@app.get("/api/users")
@require_roles("Super Admin")
def list_users():
    conn = get_connection()
    try:
        rows = [sanitize_public_user(dict(r)) for r in conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()]
        return jsonify(rows)
    finally:
        conn.close()


@app.put("/api/users/<user_id>/role")
@require_roles("Super Admin")
def update_user_role(user_id: str):
    data = request.get_json(silent=True) or {}
    role = data.get("role")
    if role not in USER_ROLES:
        return jsonify({"error": "Invalid role specified."}), 400
    conn = get_connection()
    try:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not target:
            return jsonify({"error": "User account not found."}), 404
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, user_id))
        conn.commit()
        updated = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())
        return jsonify(sanitize_public_user(updated))
    finally:
        conn.close()


@app.get("/api/dashboard")
@require_auth
def dashboard():
    conn = get_connection()
    try:
        is_customer = g.auth_user["role"] == "Customer"
        stations = [dict(r) for r in conn.execute("SELECT * FROM charging_stations").fetchall()]
        chargers = [dict(r) for r in conn.execute("SELECT * FROM chargers ORDER BY id ASC").fetchall()]
        if is_customer:
            transactions = [
                dict(r)
                for r in conn.execute(
                    """SELECT t.* FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
                       WHERE LOWER(c.email) = LOWER(?) OR LOWER(t.customer_name) = LOWER(?)
                       ORDER BY t.rowid DESC LIMIT 10""",
                    (g.auth_user["email"], g.auth_user["name"]),
                ).fetchall()
            ]
        else:
            transactions = [
                dict(r)
                for r in conn.execute("SELECT * FROM transactions ORDER BY rowid DESC LIMIT 10").fetchall()
            ]
        energy_rows = [
            dict(r) for r in conn.execute("SELECT * FROM energy_records ORDER BY id ASC").fetchall()
        ]
        recommendations = (
            []
            if is_customer
            else [
                dict(r)
                for r in conn.execute("SELECT * FROM ai_recommendations ORDER BY id ASC").fetchall()
            ]
        )

        ai_applied = _get_setting(conn, "ai_schedule_applied", "false") == "true"
        cap_kw = int(_get_setting(conn, "site_transformer_cap_kw", "400") or 400)
        latency_ms = int(_get_setting(conn, "mqtt_latency_ms", "42") or 42)
        forecast = (
            None
            if is_customer
            else compute_edge_ai_optimization(energy_rows, chargers, cap_kw, ai_applied)
        )

        return jsonify(
            {
                "stationsCount": max(24, len(stations)),
                "chargers": chargers,
                "transactions": transactions,
                "recommendations": recommendations,
                "aiScheduleApplied": ai_applied,
                "forecast": forecast,
                "revenueChart": {
                    "labels": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
                    "dcFast": [4640, 4910, 5190, 5620, 6140, 5510, 5088],
                    "acFleet": [2200, 2300, 2400, 2500, 2800, 2600, 2400],
                },
                "mqttLatencyMs": latency_ms,
            }
        )
    finally:
        conn.close()


@app.route("/api/stations", methods=["GET", "POST"])
@require_auth
def stations_collection():
    conn = get_connection()
    try:
        if request.method == "GET":
            rows = [dict(r) for r in conn.execute("SELECT * FROM charging_stations ORDER BY id ASC").fetchall()]
            return jsonify(rows)

        if g.auth_user["role"] not in ("Super Admin", "Station Admin"):
            return jsonify({"error": "Requires Super Admin or Station Admin role."}), 403

        data = request.get_json(silent=True) or {}
        name = str(data.get("name", "")).strip()
        region = str(data.get("region", "")).strip()
        if not name or not region:
            return jsonify({"error": "Station name and region are required."}), 400

        station_id = str(data.get("id") or f"STN-{int(datetime.now().timestamp()) % 10000}").strip()
        address = str(data.get("address", "")).strip() or f"{region} District"
        cap = max(50, min(2000, int(data.get("grid_capacity_kw", 250))))
        status = str(data.get("status", "Operational"))
        if status not in ("Operational", "Attention", "Maintenance"):
            status = "Operational"

        conn.execute(
            "INSERT INTO charging_stations (id, name, region, address, grid_capacity_kw, status, latitude, longitude, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (station_id, name, region, address, cap, status, 37.77, -122.41, datetime.now().strftime("%Y-%m-%d")),
        )
        conn.commit()
        created = conn.execute("SELECT * FROM charging_stations WHERE id = ?", (station_id,)).fetchone()
        return jsonify(dict(created)), 201
    finally:
        conn.close()


@app.get("/api/chargers")
@require_auth
def list_chargers():
    conn = get_connection()
    try:
        chargers = [dict(r) for r in conn.execute("SELECT * FROM chargers ORDER BY rowid DESC").fetchall()]
        history = [dict(r) for r in conn.execute("SELECT * FROM charger_history ORDER BY rowid DESC").fetchall()]
        by_charger = {}
        for h in history:
            by_charger.setdefault(h["charger_id"], []).append(h)

        result = []
        for c in chargers:
            result.append(
                {
                    "id": c["id"],
                    "stationId": c["station_id"],
                    "location": c["location"],
                    "connector": c["connector"],
                    "protocol": c["protocol"],
                    "firmware": c["firmware"],
                    "heartbeat": c["heartbeat"],
                    "status": c["status"],
                    "currentKw": c["current_kw"],
                    "maxKw": c["max_kw"],
                    "sessionInfo": c["session_info"],
                    "voltage": c["voltage"],
                    "current": c["current_amp"],
                    "temp": c["temp"],
                    "tariff": c["tariff"],
                    "sourceMode": c["source_mode"],
                    "history": by_charger.get(c["id"], []),
                }
            )
        return jsonify(result)
    finally:
        conn.close()


@app.post("/api/ai/apply")
@require_roles("Super Admin", "Station Admin")
def apply_ai():
    data = request.get_json(silent=True) or {}
    cap_kw = max(200, min(600, int(data.get("capKw", 400))))
    conn = get_connection()
    try:
        _set_setting(conn, "site_transformer_cap_kw", str(cap_kw))
        _set_setting(conn, "ai_schedule_applied", "true")
        conn.execute("UPDATE ai_recommendations SET status = 'Applied' WHERE id = 'REC-01'")
        conn.execute(
            "UPDATE chargers SET current_kw = 80.0 WHERE status = 'Charging' AND current_kw > 80"
        )
        conn.commit()
        return jsonify({"applied": True, "capKw": cap_kw})
    finally:
        conn.close()


@app.get("/api/energy")
@require_roles("Super Admin", "Station Admin", "Operator")
def energy():
    conn = get_connection()
    try:
        energy_rows = [
            dict(r) for r in conn.execute("SELECT * FROM energy_records ORDER BY id ASC").fetchall()
        ]
        chargers = [dict(r) for r in conn.execute("SELECT * FROM chargers").fetchall()]
        ai_applied = _get_setting(conn, "ai_schedule_applied", "false") == "true"
        cap_kw = int(_get_setting(conn, "site_transformer_cap_kw", "400") or 400)
        forecast = compute_edge_ai_optimization(energy_rows, chargers, cap_kw, ai_applied)
        return jsonify({"records": energy_rows, "forecast": forecast})
    finally:
        conn.close()


@app.errorhandler(404)
def not_found(_err):
    return jsonify({"error": "Endpoint not found."}), 404


@app.errorhandler(500)
def internal_error(_err):
    return jsonify({"error": "Internal Python AI service error."}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT") or os.environ.get("FLASK_PORT", "5001"))
    app.run(host="0.0.0.0", port=port, debug=False)

