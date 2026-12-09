# Give U Forward

Give U Forward is a donation-coordination application that connects donors, staff, and NGOs. It supports the full donation lifecycle: submitting an item with photos, staff review, NGO acceptance, pickup scheduling, and delivery tracking.

## Tech stack

- React, TypeScript, Vite, and Tailwind CSS for the web client
- FastAPI and SQLite for the API

## Run locally

### Frontend

```bash
npm install
npm run dev
```

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The backend seeds demo users and donation data on first run. See [backend/README.md](backend/README.md) for API details and the demo workflow.

## Project structure

- `src/` — React frontend
- `backend/` — FastAPI service
- `public/` — static assets
- `website-flow-diagram.html` — user-journey and lifecycle diagram
