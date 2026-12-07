import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
_env_db_path = os.environ.get("DATABASE_PATH", "").strip()
DB_PATH = Path(_env_db_path).resolve() if _env_db_path else (BASE_DIR / "database" / "voltedge.db")


def get_connection() -> sqlite3.Connection:
    os.makedirs(DB_PATH.parent, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    conn = get_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                mobile_number TEXT NOT NULL DEFAULT '',
                password_hash TEXT,
                google_sub TEXT,
                auth_provider TEXT NOT NULL DEFAULT 'local',
                avatar_url TEXT,
                email_verified INTEGER NOT NULL DEFAULT 0,
                role TEXT NOT NULL,
                station_scope TEXT NOT NULL,
                last_login_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at TEXT NOT NULL,
                used_at TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS charging_stations (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                region TEXT NOT NULL,
                address TEXT NOT NULL,
                grid_capacity_kw INTEGER NOT NULL,
                status TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chargers (
                id TEXT PRIMARY KEY,
                station_id TEXT NOT NULL,
                location TEXT NOT NULL,
                connector TEXT NOT NULL,
                protocol TEXT NOT NULL,
                firmware TEXT NOT NULL,
                heartbeat TEXT NOT NULL,
                status TEXT NOT NULL,
                current_kw REAL NOT NULL,
                max_kw INTEGER NOT NULL,
                session_info TEXT NOT NULL,
                voltage TEXT NOT NULL,
                current_amp TEXT NOT NULL,
                temp TEXT NOT NULL,
                tariff TEXT NOT NULL,
                source_mode TEXT NOT NULL DEFAULT 'Simulated'
            );

            CREATE TABLE IF NOT EXISTS customers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                account_type TEXT NOT NULL,
                vehicle TEXT NOT NULL,
                wallet_balance REAL NOT NULL,
                total_kwh REAL NOT NULL,
                status TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS charging_sessions (
                id TEXT PRIMARY KEY,
                charger_id TEXT NOT NULL,
                station_name TEXT NOT NULL,
                customer_id TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                duration_min INTEGER NOT NULL,
                kwh_delivered REAL NOT NULL,
                peak_kw REAL NOT NULL,
                rate_per_kwh REAL NOT NULL,
                total_cost REAL NOT NULL,
                status TEXT NOT NULL,
                telemetry_source TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                session_id TEXT,
                customer_id TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                charger_id TEXT NOT NULL,
                kwh REAL NOT NULL,
                rate REAL NOT NULL,
                amount REAL NOT NULL,
                payment_method TEXT NOT NULL,
                status TEXT NOT NULL,
                timestamp TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS energy_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slot_label TEXT NOT NULL,
                station_id TEXT NOT NULL,
                actual_kwh REAL NOT NULL,
                predicted_kwh REAL NOT NULL,
                optimized_kwh REAL NOT NULL,
                grid_price_usd REAL NOT NULL,
                data_source TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ai_recommendations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                summary TEXT NOT NULL,
                target_station TEXT NOT NULL,
                cap_kw INTEGER NOT NULL,
                estimated_savings_daily REAL NOT NULL,
                confidence REAL NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS iot_devices (
                id TEXT PRIMARY KEY,
                charger_id TEXT NOT NULL,
                device_type TEXT NOT NULL,
                protocol TEXT NOT NULL,
                broker_topic TEXT NOT NULL,
                thingsboard_token TEXT NOT NULL,
                rssi_dbm INTEGER NOT NULL,
                latency_ms INTEGER NOT NULL,
                firmware TEXT NOT NULL,
                telemetry_mode TEXT NOT NULL,
                last_payload TEXT NOT NULL,
                last_seen TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tariffs (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                time_window TEXT NOT NULL,
                rate_per_kwh REAL NOT NULL,
                charger_type TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS charger_history (
                id TEXT PRIMARY KEY,
                charger_id TEXT NOT NULL,
                title TEXT NOT NULL,
                detail TEXT NOT NULL,
                timestamp TEXT NOT NULL
            );
            """
        )

        # Idempotent column upgrades for existing SQLite databases
        existing_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        migrations = [
            ("mobile_number", "TEXT NOT NULL DEFAULT ''"),
            ("password_hash", "TEXT"),
            ("google_sub", "TEXT"),
            ("auth_provider", "TEXT NOT NULL DEFAULT 'local'"),
            ("avatar_url", "TEXT"),
            ("email_verified", "INTEGER NOT NULL DEFAULT 0"),
            ("last_login_at", "TEXT"),
        ]
        for col_name, col_def in migrations:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")

        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL"
        )
        conn.execute("UPDATE users SET role = 'Super Admin' WHERE role = 'Operations Admin'")
        conn.execute("UPDATE users SET role = 'Station Admin' WHERE role = 'Energy Engineer'")
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('currency_code', 'USD')"
        )
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('currency_symbol', '$')"
        )
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('currency_baseline', 'NATIVE_USD')"
        )
        conn.commit()
    finally:
        conn.close()

