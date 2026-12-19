# PackGuard — Pack Artwork Checker & Version Tracker

Full-stack cosmetics packaging compliance checker, 5-step human approval workflow, and tamper-evident audit ledger built for **Pilgrim Build Challenge — Project 03**.

## Live Deployment

| Service | URL |
|---|---|
| **Frontend App (Cloudflare Pages)** | _TBD — update after Step 7 deployment_ |
| **Backend API (Render)** | _TBD — update after Step 7 deployment_ |
| **OpenAPI Docs (`/docs`)** | _TBD — update after Step 7 deployment_ |

> **Reviewer Access:** Demo reviewer credentials are intentionally **not** committed to this repository. Sign-in accounts (covering all 5 workflow roles, including two Design Leads to test self-approval blocking) are provided separately via Pilgrim's submission portal.

## Tech Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL 16, `psycopg`, Pydantic v2, `PyJWT`, `bcrypt`, `httpx`, `tenacity`, Pillow
- **Hybrid Checker:** `rapidocr-onnxruntime` (local CPU ONNX) + Vision LLM (`gemini-3.5-flash-lite` primary, `gpt-4o-mini` fallback) + deterministic Python rules (`1.1–3.3`) + selective semantic claim check
- **Frontend:** React 18, Vite 6, Tailwind CSS 3, React Router 6, Lucide React
- **Storage & Infra:** Pluggable object storage (`supabase` | `s3` | `r2` | `local`), Docker / Docker Compose, Render, Cloudflare Pages

## Architecture Overview

PackGuard is a single monorepo organized as a **Domain-Based Modular Monolith**:

- `backend/app/core/` — Config, DB session, `bcrypt`/`PyJWT` helpers, pluggable storage adapter, idempotent product & user seeder.
- `backend/app/auth/` — JWT login, current-user dependency, role-based access guards.
- `backend/app/products/` — Authoritative SKU master API (`P1`–`P8` from `data/product_master.csv`).
- `backend/app/artworks/` — Versioned artwork upload (PNG/JPEG, <=10 MB), review queue filtering (`my_turn`), version detail, and `artwork,error_type,detail` CSV export.
- `backend/app/workflow/` — 5-step approval state machine (`DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR`) with self-approval blocking, mandatory rejection comments, turnaround timings, and atomic `SUPERSEDED` / `READY_TO_PRINT` promotion.
- `backend/app/checker/` — 4-stage compliance pipeline (RapidOCR geometry → Vision verbatim extraction → bidirectional reconciler → modular rules `1.1–3.3` + bonus checks → selective claim matcher) plus `batch_evaluate.py`.
- `backend/app/audit/` — Append-only `audit_logs` protected by PostgreSQL row-level triggers and an advisory-locked SHA-256 hash chain (`GET /api/audit/verify`).
- `frontend/src/` — Reviewer workspace (`LoginPage`, `QueuePage`, `ArtworkDetailPage`, `AuditTrailPage`, `UploadArtworkModal`).

See [BUILD_LOG.md](BUILD_LOG.md) for architecture diagrams, design trade-offs, live evaluation metrics, bugs fixed, limitations, and cost estimates.

## Local Setup

### Option A: Docker Compose (PostgreSQL + Backend)

1. Copy `.env.example` to `.env` and populate `JWT_SECRET_KEY`, `SEED_DEFAULT_PASSWORD`, and at least one Vision API key (`GEMINI_API_KEY` or `OPENAI_API_KEY`).
2. Start PostgreSQL and the containerized FastAPI backend (runs Alembic migrations and idempotent seeding automatically on boot):
   ```bash
   docker compose up --build
   ```
3. Verify the API health check:
   ```bash
   curl http://localhost:8000/health
   ```
4. Start the frontend dev server in a second terminal:
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev
   ```

### Option B: Native Dev Setup

1. Start PostgreSQL only: `docker compose up -d postgres`
2. Configure `.env` from `.env.example` (keeping `DATABASE_URL` pointing to `localhost:5432`).
3. Backend (from `backend/`):
   ```bash
   python -m venv .venv
   # Activate .venv, then:
   python -m pip install -r requirements.txt
   python -m alembic upgrade head
   python -m app.core.seed
   python -m uvicorn app.main:app --reload --port 8000
   ```
4. Frontend (from `frontend/`):
   ```bash
   cp .env.example .env
   npm install
   npm run dev
   ```

## Running Tests & Batch Evaluation

### Automated Test Suite (Backend)
Tests are organized by layer under `backend/tests/unit/` and `backend/tests/integration/` and run against an isolated `packguard_test` PostgreSQL database (auto-created with real Alembic migrations):

```bash
# From repo root (Windows venv shown; use backend/.venv/bin/python on Linux/macOS)
backend\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Production Build
```bash
cd frontend
npm run build
```

### Regenerate `output/check_results.csv`
Requires a valid `GEMINI_API_KEY` or `OPENAI_API_KEY` in `.env`:

```bash
cd backend
.venv\Scripts\python.exe -m app.checker.batch_evaluate
```

## Key API Endpoints

- `GET /health` — Live DB connectivity check
- `POST /api/auth/login` | `GET /api/auth/me`
- `GET /api/products` | `GET /api/products/{product_code}`
- `GET /api/artworks` (`?status=&waiting_on_role=&my_turn=true`)
- `POST /api/artworks/upload` | `GET /api/artworks/{artwork_code}`
- `POST /api/versions/{version_id}/recheck`
- `POST /api/versions/{version_id}/approve` | `POST /api/versions/{version_id}/reject`
- `GET /api/artworks/export-csv` | `GET /api/versions/{version_id}/report.csv`
- `GET /api/audit` | `GET /api/audit/verify`
