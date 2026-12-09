import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "data" / "giveuforward.sqlite3"


def database_path() -> Path:
    return Path(os.getenv("DATABASE_PATH", str(DEFAULT_DB_PATH))).expanduser()


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 10000")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    with connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL CHECK (role IN ('user', 'ngo', 'admin')),
                name TEXT NOT NULL,
                email TEXT UNIQUE,
                phone TEXT UNIQUE,
                registration_number TEXT,
                password_hash TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('active', 'pending', 'rejected')),
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS otp_codes (
                identifier TEXT PRIMARY KEY,
                code_hash TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                last_sent_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS invite_keys (
                key_hash TEXT PRIMARY KEY,
                role TEXT NOT NULL CHECK (role IN ('ngo', 'admin')),
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                used_at TEXT
            );

            CREATE INDEX IF NOT EXISTS users_role_status
                ON users(role, status);

            CREATE TABLE IF NOT EXISTS donations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                donor_id INTEGER NOT NULL REFERENCES users(id),
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                item_condition TEXT NOT NULL
                    CHECK (item_condition IN ('new', 'good', 'fair')),
                quantity INTEGER NOT NULL CHECK (quantity > 0),
                pickup_address TEXT NOT NULL,
                pickup_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending_review'
                    CHECK (status IN (
                        'pending_review', 'available', 'accepted', 'picked_up',
                        'delivered', 'rejected'
                    )),
                review_note TEXT,
                reviewer_id INTEGER REFERENCES users(id),
                reviewed_at TEXT,
                review_checklist TEXT,
                accepted_ngo_id INTEGER REFERENCES users(id),
                accepted_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS donation_images (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                donation_id INTEGER NOT NULL REFERENCES donations(id) ON DELETE CASCADE,
                storage_name TEXT NOT NULL UNIQUE,
                original_name TEXT NOT NULL,
                content_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS donation_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                donation_id INTEGER NOT NULL REFERENCES donations(id) ON DELETE CASCADE,
                actor_id INTEGER REFERENCES users(id),
                event_type TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS pickup_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                donation_id INTEGER NOT NULL UNIQUE REFERENCES donations(id) ON DELETE CASCADE,
                status TEXT NOT NULL DEFAULT 'requested'
                    CHECK (status IN ('requested', 'scheduled', 'picked_up', 'delivered')),
                preferred_date TEXT NOT NULL,
                address TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS donations_status_created
                ON donations(status, created_at);
            CREATE INDEX IF NOT EXISTS donations_donor_created
                ON donations(donor_id, created_at);
            CREATE INDEX IF NOT EXISTS donation_events_donation
                ON donation_events(donation_id, created_at);
            """
        )
        donation_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(donations)").fetchall()
        }
        if "review_checklist" not in donation_columns:
            connection.execute(
                "ALTER TABLE donations ADD COLUMN review_checklist TEXT"
            )
        connection.execute(
            """
            CREATE INDEX IF NOT EXISTS donation_images_donation
            ON donation_images(donation_id, id)
            """
        )
