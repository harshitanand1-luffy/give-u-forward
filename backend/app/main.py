"""Give U Forward API — FastAPI application entry point."""

import logging
import os
from datetime import date, timedelta

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import connect, initialize_database
from app.routes.auth import DEMO_ACCOUNTS, DEMO_PASSWORD, demo_accounts_enabled, router as auth_router
from app.routes.admin import router as admin_router
from app.routes.donations import _record_event, router as donations_router
from app.security import hash_password, secret_key

logger = logging.getLogger("giveuforward")
app = FastAPI(title="Give U Forward API", version="1.0.0")

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:8443").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True,
                   allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"])

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(donations_router)


@app.on_event("startup")
def startup() -> None:
    secret_key()
    initialize_database()
    if demo_accounts_enabled():
        with connect() as conn:
            demo_ids: dict[str, int] = {}
            for role, name, email in DEMO_ACCOUNTS:
                existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
                if existing:
                    demo_ids[role] = existing["id"]
                    continue
                cur = conn.execute(
                    "INSERT INTO users(role, name, email, password_hash, status) VALUES (?, ?, ?, ?, 'active')",
                    (role, name, email, hash_password(DEMO_PASSWORD)),
                )
                demo_ids[role] = cur.lastrowid

            if conn.execute("SELECT COUNT(*) AS count FROM donations").fetchone()["count"] == 0:
                donor_id = demo_ids["user"]
                seeds = (
                    ("Warm winter jackets", "Clothing",
                     "Four clean, warm jackets in mixed adult sizes, ready for a new home.",
                     "good", 4, "12 MG Road, Tumakuru, Karnataka",
                     (date.today() + timedelta(days=7)).isoformat(), "pending_review"),
                    ("School notebooks and art kits", "Education",
                     "Unused notebooks, pencils and drawing supplies for primary school students.",
                     "new", 12, "12 MG Road, Tumakuru, Karnataka",
                     (date.today() + timedelta(days=9)).isoformat(), "available"),
                )
                for item in seeds:
                    cur = conn.execute(
                        """INSERT INTO donations(donor_id, title, category, description, item_condition,
                           quantity, pickup_address, pickup_date, status, reviewer_id, reviewed_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ?='available' THEN datetime('now') ELSE NULL END)""",
                        (donor_id, *item[:8], demo_ids["admin"] if item[7] == "available" else None, item[7]),
                    )
                    did = cur.lastrowid
                    conn.execute("INSERT INTO pickup_requests(donation_id, preferred_date, address) VALUES (?, ?, ?)",
                                 (did, item[6], item[5]))
                    _record_event(conn, did, donor_id, "submitted",
                                  "Donation and pickup request submitted for staff review.")
                    if item[7] == "available":
                        _record_event(conn, did, demo_ids["admin"], "approved",
                                      "Item reviewed and approved. It is now available to NGO partners.")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
