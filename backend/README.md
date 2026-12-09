# Give U Forward API

FastAPI and SQLite service for Give U Forward account access and the item
donation, staff review, NGO acceptance, pickup, and delivery demo workflow.

## Run locally

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000`; interactive API docs are at
`http://localhost:8000/docs`. SQLite data is stored in
`backend/data/giveuforward.sqlite3` by default. Override it with `DATABASE_PATH`.

User verification codes are logged by the API in development. For local testing
only, `EXPOSE_OTP=true` also includes a development code in the response when
SMTP is not configured.

For local sign-in without email delivery, explicitly set
`ENABLE_DEMO_ACCOUNTS=true` while `APP_ENV=development`. The backend then seeds
demo accounts for all roles and two example donation requests (one awaiting
staff review, one approved and visible to NGOs). The shared demo password is
`GiveForwardDemo2026!`:

- User: `demo.user@example.com`
- NGO: `demo.ngo@example.com`
- Staff: `demo.staff@example.com`

Demo accounts are disabled by default and cannot sign in unless this opt-in is
set in development mode. Existing demo accounts in an old local database are
also blocked when the opt-in is off. Never enable the demo accounts in a
reachable production deployment; `APP_ENV=production` disables the opt-in.

## Donation demo walkthrough

1. Sign in as the donor. Submit an item with its condition, quantity, pickup
   address, preferred pickup date, and 1–5 photos of the item. JPEG, PNG, and
   WebP images are accepted, up to 5 MB each. It enters the staff review queue,
   and a pickup request is created with it.
2. Sign in as staff and inspect the submitted photos and item details. Approval
   requires all four human-review checks (clear description, acceptable
   condition, safe to distribute, and matching photos); rejection requires a
   note. Approved items appear on the NGO donation board.
3. Sign in as the NGO. Accept an available item to schedule pickup, then mark it
   picked up and delivered. Each action is recorded in the item timeline.
4. Return to the donor account to see the review decision and fulfilment
   progress.

Photos are stored outside the public web root in `backend/data/uploads` by
default. Set `UPLOAD_DIRECTORY` to choose another private local directory.
Photo downloads require an authenticated donor, staff member, or an NGO that
can access that donation. Demo donation data is only seeded when the database
has no donations yet; the legacy no-photo sample can be rejected but cannot be
approved. Newly submitted donations must include photos.

The role dashboards call `GET /api/donations` and the create, review, accept,
pickup, and authenticated image endpoints below.

## Configure email OTP (Gmail example)

1. In your Google Account, turn on 2-Step Verification and create an App
   Password. Use the generated App Password, not your normal Google password.
2. Copy `backend/.env.example` to `backend/.env` and set `SMTP_USERNAME`,
   `SMTP_PASSWORD`, and `SMTP_FROM` to your Gmail address and App Password.
   The example already has Gmail's SMTP host and TLS port.
3. Keep `APP_ENV=development` while testing, then restart the backend from the
   project root:

   ```bash
   PYTHONPATH=backend backend/.venv/bin/uvicorn app.main:app \
     --reload --env-file backend/.env
   ```

4. Open `/login/user?mode=signup`, request a code, and check the inbox (and spam
   folder). The OTP is valid for 10 minutes; requests are rate limited.

Other email providers work if you replace the SMTP host, port, TLS mode, sender,
and credentials with the values supplied by that provider. Never commit
`backend/.env` or paste email credentials into chat. Production deployments
must set `APP_ENV=production` and a long random `SECRET_KEY`; OTP requests return
an error instead of logging codes when email isn't configured.

## Invite-only accounts

Create an NGO or initial staff/admin invite from the project root:

```bash
PYTHONPATH=backend python3 -m app.cli create-invite --role admin
PYTHONPATH=backend python3 -m app.cli create-invite --role ngo
```

Each generated key is single-use; copy it when printed. NGO applications remain
pending until an authenticated staff account approves them through
`GET /api/admin/ngo-applications` and
`POST /api/admin/ngo-applications/{user_id}/decision` with `{"status":"active"}`
or `{"status":"rejected"}`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_ENV` | `development` | Use `production` to disable development OTP behavior and demo accounts. |
| `ENABLE_DEMO_ACCOUNTS` | `false` | Explicitly seed demo accounts only for local development. |
| `SECRET_KEY` | generated locally | Set a long, random secret in production; required there. |
| `DATABASE_PATH` | `backend/data/giveuforward.sqlite3` | SQLite database location. |
| `UPLOAD_DIRECTORY` | `backend/data/uploads` | Private directory for submitted item photos. |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:8443` | Comma-separated frontend origins. |
| `EXPOSE_OTP` | unset | Return the OTP in the response only when explicitly set to `true`. |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Optional frontend API URL, set when building/running Vite. |
| `SMTP_HOST` | unset | Provider SMTP server; OTP falls back to the development log if unset. |
| `SMTP_PORT` | `587` | SMTP port (typically 587 with STARTTLS or 465 with SSL). |
| `SMTP_USE_TLS` | `true` | Upgrade SMTP with STARTTLS. |
| `SMTP_USE_SSL` | `false` | Use implicit SSL instead of STARTTLS. |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | unset | Provider credentials; set both or neither. |
| `SMTP_FROM` | unset | Verified sender email address. |

The development secret is generated into the ignored SQLite data directory.
Production also requires a configured SMTP provider and HTTPS. Passwords are
PBKDF2-hashed; invite keys and OTPs are stored as keyed hashes. Authenticated
API requests use a signed bearer token with a seven-day lifetime.

## Endpoints

- `POST /api/auth/otp` and `POST /api/auth/otp/verify` — user OTP registration.
- `POST /api/auth/invite/{ngo|admin}` — invite-key account activation.
- `POST /api/auth/signin` — role-specific password sign-in.
- `GET /api/auth/me` — current active account.
- `GET /api/admin/ngo-applications` and `POST /api/admin/ngo-applications/{id}/decision` — NGO review.
- `GET /api/donations` — role-specific donation list (donor's own items, review queue, or available/accepted NGO items).
- `POST /api/donations` — donor creates an item and pickup request.
- `POST /api/donations/{id}/review` — staff approves or rejects a submitted item.
- `GET /api/donations/{id}/images/{image_id}` — authenticated access to an item photo.
- `POST /api/donations/{id}/accept` — NGO accepts an approved item and schedules its pickup.
- `POST /api/donations/{id}/pickup` — assigned NGO or staff marks an item picked up or delivered.
- `GET /api/health` — health check.
