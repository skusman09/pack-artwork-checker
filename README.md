# PackGuard — Pack Artwork Checker & Version Tracker

Full-stack cosmetics packaging compliance checker, 5-gate sequential approval workflow, and tamper-evident SHA-256 audit ledger built for **Pilgrim Build Challenge — Project 03**.

## Live Links

| Service | URL |
|---|---|
| **Live App (Cloudflare Pages)** | https://packguards.pages.dev |
| **Backend API (Render)** | `[RENDER_BACKEND_URL]` |
| **OpenAPI Docs (`/docs`)** | `[RENDER_BACKEND_URL]/docs` |
| **Repository** | https://github.com/skusman09/03-pack-artwork-checker |

- **Optional Walkthrough Video:** Set `VITE_DEMO_VIDEO_URL` in the frontend environment to any YouTube, Loom, or direct `.mp4`/`.webm` URL to embed a video player on the landing page (`/`). When unset, PackGuard renders a 3-step live evaluation preview linking into the workspace.

## Demo Reviewer Accounts

All 6 seeded accounts are defined in `backend/app/core/seed.py` (`SEED_USERS`) and mirrored in `frontend/src/lib/demoAccounts.js`. Two Design Lead accounts are seeded so evaluators can verify both **Step 1 self-approval blocking** (`HTTP 403`) and a valid **Step 1 sign-off** in the same session.

| Email | Role & Reviewer | Scope | Password |
|---|---|---|---|
| `design1@packguard.test` | Design Lead — Aarav Mehta | Upload revisions · Step 1 sign-off | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |
| `design2@packguard.test` | Design Lead — Diya Nair | Upload revisions · Step 1 sign-off | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |
| `brand@packguard.test` | Brand Manager — Rohan Kapoor | Step 2 sign-off | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |
| `regulatory@packguard.test` | Regulatory Lead — Meera Iyer | Step 3 sign-off · Audit ledger | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |
| `quality@packguard.test` | Quality Assurance — Kabir Shah | Step 4 sign-off · Audit ledger | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |
| `vendor@packguard.test` | Print Vendor — Vikram Rao | Step 5 final print sign-off | `SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD` |

> **Why is there no public signup?** PackGuard models an internal packaging-compliance RBAC workflow where each approval gate requires an authorized role and maker-checker separation. Public self-signup is intentionally disabled so users cannot self-provision privileged reviewer roles; demo passwords are supplied via environment variables (`SEED_DEFAULT_PASSWORD` / `VITE_DEMO_PASSWORD`) and the submission portal's reviewer-access field rather than committed to git.

## Core Capabilities

- **Automated Compliance Checks (Rules `1.1–3.3`):** 4-stage hybrid pipeline combining local CPU `RapidOCR` spatial/font-height analysis, verbatim Vision LLM extraction (`gemini-3.5-flash-lite` primary with `gpt-4o-mini` failover), bidirectional anti-autocorrect reconciliation, deterministic Python rule validators (`1.1–3.3` + expiry/duplicate/panel-mismatch checks), and selective LLM semantic checks for `Rule 3.1`.
- **Immutable `v1 → v2` Versioning:** Every upload (PNG/JPEG, ≤10 MB) is SHA-256 hashed, validated via Pillow, persisted to object storage, and tracked as an immutable version starting fresh at Step 1 (`IN_REVIEW`). Uploading a new revision preserves prior versions; Step 5 atomically marks any prior `READY_TO_PRINT` version `SUPERSEDED`.
- **5-Gate Sequential Maker-Checker Workflow:** Strictly enforces `DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR` with uploader self-approval blocking (`403`), mandatory rejection comments (`422` + SQL `CHECK`), per-step turnaround timings, and human-only `READY_TO_PRINT` promotion (automation never approves artwork).
- **Append-Only SHA-256 Audit Ledger:** Every state change writes a canonical JSON `audit_logs` record inside the same DB transaction, serialized with PostgreSQL `pg_advisory_xact_lock` and protected by `BEFORE UPDATE OR DELETE` row-level triggers. Reviewers can run **Verify Chain** (`GET /api/audit/verify`) to recompute the entire hash chain end to end.
- **Consolidated & Version CSV Exports:** Fail-closed `artwork,error_type,detail` CSV exports for both the full queue (`GET /api/artworks/export-csv`, batch-loaded in constant SQL queries) and individual versions (`GET /api/versions/{version_id}/report.csv`). Emits `CHECK_FAILED` / `CHECK_PENDING` instead of false `NONE` when a check has not passed.
- **Installable PWA with `NetworkOnly` API Caching:** Built with `vite-plugin-pwa`, custom `BrandMark` icons (`192`, `512`, `maskable`, `apple-touch-icon`), dynamic Light/Dark `<meta name="theme-color">`, an in-menu `Install App` prompt, and Workbox `NetworkOnly` rules for `/api/*` and `*.onrender.com/*` so live compliance/approval state is never served stale from cache.

## Architecture & Stack

### Tech Stack
- **Backend:** Python 3.12 (`3.11.11` pinned for Render), FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL 16 (NeonDB in production), `psycopg[binary]`, Pydantic v2 / `pydantic-settings`, `PyJWT`, `bcrypt`, `httpx`, `tenacity`, `boto3`, Pillow, `rapidocr-onnxruntime`, `pytest`
- **Frontend:** React 18, Vite 6 (`@rollup/wasm-node` alias for cross-platform builds), Tailwind CSS 3, React Router 6, Lucide React, `vite-plugin-pwa`
- **Storage & Deployment:** Pluggable object storage (`local` for dev, Cloudflare `r2` / `s3` / `supabase` supported), Docker / Docker Compose, Render (backend), Cloudflare Pages (frontend)

### Folder Overview
```text
03-pack-artwork-checker/
├── backend/
│   ├── alembic/             # Migration config & 0001_initial_schema.py (triggers + constraints)
│   ├── app/
│   │   ├── core/            # Settings, DB engine, JWT/bcrypt security, storage adapters, seeder
│   │   ├── auth/            # Login endpoint, JWT bearer auth, role guard dependencies
│   │   ├── products/        # SKU master catalog API (P1–P8 from data/product_master.csv)
│   │   ├── artworks/        # Upload validation, version listing, detail view, fail-closed CSV export
│   │   ├── workflow/        # 5-step approval state machine & decision history
│   │   ├── checker/         # RapidOCR, Vision client, reconciler, rules 1.1–3.3, claim matcher, CLI
│   │   ├── audit/           # Advisory-locked SHA-256 hash chain & verify endpoint
│   │   └── main.py          # App factory, lifespan JWT fail-fast, CORS, router mounts
│   ├── tests/
│   │   ├── unit/            # Checker rules, normalizers, reconciler, config/Alembic tests
│   │   └── integration/     # DB immutability triggers, end-to-end RBAC workflow & audit chain
│   ├── Dockerfile           # Slim Python 3.12 image with OpenCV/RapidOCR OS libs
│   └── entrypoint.sh        # Runs alembic upgrade head, seed, and uvicorn
├── frontend/
│   ├── public/              # _redirects (SPA fallback), favicon.svg, PWA icons
│   └── src/
│       ├── components/      # AppLayout, WalkthroughPlayer, UploadArtworkModal, StatusPill, ui/*
│       ├── context/         # AuthContext (sync boot splash), ThemeContext (Light/Dark + meta sync)
│       ├── hooks/           # usePwaInstall
│       ├── lib/             # api.js, permissions.js, demoAccounts.js, walkthrough.js, format.js
│       └── pages/           # LandingPage, LoginPage, QueuePage, ArtworkDetailPage, AuditTrailPage
├── data/                    # Read-only challenge pack inputs (rules.md, product_master.csv, artworks/)
├── output/                  # Generated check_results.csv
├── docker-compose.yml       # Local PostgreSQL 16 + backend container
├── .env.example             # Backend environment template (placeholders only)
└── BUILD_LOG.md             # Problem statement, architecture, decisions, live metrics, and bugs fixed
```

## Local Setup & Verification

### Environment Variables
Copy the placeholder templates (never commit `.env`):
- Root `.env.example` → `.env`: `DATABASE_URL` (bare `postgres://` / `postgresql://` auto-normalized to `postgresql+psycopg://`), `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES`, `SEED_DEFAULT_PASSWORD`, `VISION_PRIMARY_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `STORAGE_BACKEND` (`local` | `r2` | `s3`), `S3_*` settings for R2/S3, and `CORS_ORIGINS`.
- `frontend/.env.example` → `frontend/.env`: `VITE_API_BASE_URL`, `VITE_ENABLE_DEMO_LOGIN`, `VITE_DEMO_PASSWORD`, and optional `VITE_DEMO_VIDEO_URL`.

### Option A: Docker Compose (PostgreSQL + Backend)
```bash
cp .env.example .env
# Populate JWT_SECRET_KEY, SEED_DEFAULT_PASSWORD, and GEMINI_API_KEY (or OPENAI_API_KEY)
docker compose up --build
curl http://localhost:8000/health
```

### Option B: Native Backend + Frontend
```bash
# 1. Start PostgreSQL
docker compose up -d postgres

# 2. Backend (from backend/)
cd backend
python -m venv .venv
# Activate .venv (Windows: .venv\Scripts\Activate.ps1 | macOS/Linux: source .venv/bin/activate)
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m app.core.seed
python -m uvicorn app.main:app --reload --port 8000

# 3. Frontend (new terminal, from frontend/)
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Verification Commands
```bash
# Backend pytest suite (unit + integration against auto-created packguard_test DB)
backend\.venv\Scripts\python.exe -m pytest -v

# Frontend production build + PWA manifest/SW generation
cd frontend && npm run build

# Regenerate output/check_results.csv (requires live GEMINI_API_KEY or OPENAI_API_KEY)
cd backend && .venv\Scripts\python.exe -m app.checker.batch_evaluate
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

See [BUILD_LOG.md](BUILD_LOG.md) for the full chronological build log, architecture diagram, design tradeoffs, live evaluation metrics, bugs resolved, limitations, and cost estimates.
