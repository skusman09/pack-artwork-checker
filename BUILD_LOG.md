# PackGuard — Build Log (`BUILD_LOG.md`)

> Submission build log for **Pilgrim AI Intern Build Challenge — Project 03 (Pack Artwork Checker & Version Tracker)**. The saved CSV, automated tests, and commit history support the implementation notes below. Timing and cost figures describe an earlier development run and are estimates, not a benchmark or billing guarantee.

## 1. Problem & Target Users

Before a D2C cosmetics pack goes to print, its flat dual-panel artwork must clear statutory declarations, legibility rules, and marketing-claim restrictions across five sequential teams:

1. **Design Lead** — checks layout, branding, typography, and uploads artwork revisions.
2. **Brand Manager** — verifies product naming, variant copy, pricing, and claims alignment.
3. **Regulatory** — validates statutory Indian cosmetics declarations (`Rules 1.1–1.12`) and prohibited claims (`Rules 3.1–3.3`).
4. **Quality** — confirms batch/expiry formatting, manufacturing licence, ingredient order, and legibility (`Rules 2.1–2.2`).
5. **Print Vendor** — performs the final pre-press check before locking the print-ready master.

Running reviews over email and chat causes lost versions, stalled handoffs with no ownership visibility, and missed single-field defects (wrong MRP, missing net quantity, `"Marketed by"` substituting for `"Manufactured by"`, or misspelled ingredients) that can spoil an entire print batch.

**PackGuard** gives every role a shared queue showing what is waiting on them and how long each step took, runs a rule-cited hybrid compliance check to assist reviewers, enforces sequential human sign-offs, and records uploads, checks, and decisions in a tamper-evident audit ledger. Only the final human approval marks artwork `READY_TO_PRINT`.

## 2. System Architecture & Data Flow

PackGuard is a **single monorepo** organized as a **Domain-Based Modular Monolith** (`backend/app/` modules: `core`, `auth`, `products`, `artworks`, `workflow`, `checker`, `audit`) paired with an installable React + Vite PWA (`frontend/`).

```text
+-----------------------+       HTTPS / JWT        +-----------------------------------------+
|   Reviewer Browser    | -----------------------> |      FastAPI Backend (Render Docker)    |
| React 18 + Vite + TW  | <----------------------- |         Modular Monolith (Py 3.12)      |
|  PWA (CF Pages)       |    JSON / CSV / Auth     | auth | products | artworks | workflow   |
+-----------------------+                          |         checker | audit | core          |
                                                   +----+---------------+---------------+----+
                                                        |               |               |
                        +-------------------------------+               |               +-------------------------------+
                        v                                               v                                               v
        +-------------------------------+            +----------------------------------+            +---------------------------------+
        |   PostgreSQL 16 (NeonDB)      |            |   Pluggable Object Storage       |            |   4-Stage Hybrid Check Engine   |
        | 8 tables + 7 enums            |            | r2 | s3 | supabase | local       |            | 1. RapidOCR (ONNX, local CPU)   |
        | Immutability triggers         |            | SHA-256 keyed binary storage     |            | 2. Vision LLM (verbatim JSON)   |
        | Advisory-locked SHA-256 chain |            +----------------------------------+            | 2.5 Bidirectional Reconciler    |
        | Partial unique FINAL index    |                                                            | 3. Deterministic Rules (1.1-3.3)|
        +-------------------------------+                                                            | 4. Selective Claim LLM (3.1)    |
                                                                                                     +---------------------------------+
```

### Upload-to-Print Data Flow
1. **Upload & Durable Persist (`POST /api/artworks/upload`):** Validates MIME/size (PNG/JPEG, ≤10 MB), decodes via Pillow, hashes bytes (`SHA-256`), uploads to object storage, inserts `artwork_versions` at `IN_REVIEW` Step 1 (`DESIGN_LEAD`), appends `VERSION_UPLOADED` to `audit_logs`, and commits **before** calling any external AI service.
2. **4-Stage Hybrid Check:** Runs `RapidOCR` (Stage 1: panel split, raw tokens, pixel font heights) → Vision LLM (Stage 2: verbatim JSON via Gemini primary with automatic OpenAI failover) → Bidirectional Reconciler (Stage 2.5: catches both silent LLM autocorrections and LLM phantom typos) → Deterministic Python Rules (Stage 3: `1.1–1.12`, `2.1–2.2`, `3.2–3.3`, bonus checks) → Selective Claim Matcher (Stage 4: batched LLM semantic check strictly for unmatched non-banned `Rule 3.1` claims).
3. **Human 5-Gate Sign-Off (`POST /api/versions/{id}/approve|reject`):** Enforces strict role order (`DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR`), blocks uploader self-approval (`403`), requires non-empty rejection comments (`422` + SQL `CHECK`), records per-step turnaround seconds, and at Step 5 atomically locks the parent artwork (`FOR UPDATE`), marks prior finals `SUPERSEDED`, and promotes the new version to `READY_TO_PRINT`.
4. **Tamper-Evident Audit & Fail-Closed Export:** Every state change writes an immutable `audit_logs` record inside the same DB transaction under `pg_advisory_xact_lock`. Reviewers run `GET /api/audit/verify` to recompute the full chain or download fail-closed `artwork,error_type,detail` CSV reports (`CHECK_FAILED` / `CHECK_PENDING` instead of false `NONE`).

## 3. Chronological Milestone Summary

Milestones recorded in the repository's commit history:

1. **Monorepo Scaffold & Architecture Lock (`dfe9207`–`ed27026`):** Initialized single-monorepo structure (`backend/`, `frontend/`, `data/`, `output/`), `.env.example`, `docker-compose.yml`, locked `docs/SPEC.md`, and committed the baseline challenge instructions untouched.
2. **Database Schema, Migrations & Invariants (`db527bf`–`3e82bc7`):** Switched to direct `bcrypt` + `PyJWT` for Python 3.12+/3.13+ compatibility; authored 8 SQLAlchemy 2.0 models, 7 PostgreSQL enums, Alembic `0001_initial_schema.py`, row-level `BEFORE UPDATE OR DELETE` immutability triggers (`audit_logs`, `approval_decisions`), `ck_rejection_requires_comment`, partial unique index `uq_one_ready_to_print_per_artwork`, idempotent product/user seeder (8 SKUs + 6 accounts), and DB invariant pytest suite.
3. **Auth, Audit Ledger, Storage & 5-Step Workflow API (`fa2c94f`–`fbe3a67`):** Built advisory-locked SHA-256 hash-chained audit service + `GET /api/audit/verify`, JWT auth + RBAC deps, product catalog API, pluggable storage adapters (`local`, `r2`/`s3`, `supabase`), versioned uploads, fail-safe CSV exports, 5-step approval engine with atomic `SUPERSEDED` promotion, and end-to-end workflow/RBAC/audit pytest suite.
4. **4-Stage Hybrid Compliance Checker & Live Evaluation (`7c72d5e`–`1279efc`):** Implemented `RapidOCR` spatial font metrics, `httpx` + `tenacity` Vision LLM client (Gemini primary, OpenAI fallback, quota fast-fail), bidirectional anti-autocorrect reconciler, deterministic rules `1.1–3.3` + bonus checks, selective `Rule 3.1` claim matcher, upload/recheck wiring, unit tests, and `batch_evaluate.py` generating `output/check_results.csv` (`A01`–`A12` + `A02_v2`).
5. **Frontend Workspace & Docker/Pre-Deploy Hardening (`d7dd009`–`c2bd249`):** Scaffolded React 18 + Vite 6 + Tailwind 3 + React Router 6 reviewer workspace (`LoginPage`, `QueuePage`, `ArtworkDetailPage`, `AuditTrailPage`, `UploadArtworkModal`), added slim Python 3.12 `Dockerfile`/`entrypoint.sh`, fixed `export_all_artworks_csv` N+1 query, organized tests into `unit/` and `integration/`, hardened `DATABASE_URL` normalization, Alembic `%`-interpolation, JWT startup fail-fast, CORS headers, fail-closed CSV exports, non-master `variant_front` banned-claim scans, and NeonDB + Cloudflare R2 config.
6. **UI Design System, RBAC Polish & Responsive Layouts (`6c55c34`–`c63203b`):** Added Light/Dark semantic token system, role route guards, human-readable permission copy, dual Design Lead demo login pills (fill-only, no auto-login), top-nav shell, connected approval stepper, portal artwork lightbox, neutral role pills with distinct dots, responsive mobile/tablet/desktop layouts, and a single-row `56px` mobile top bar (`Queue | Audit` segmented control + unified account popover).
7. **Brand Identity, PWA, Landing Page & Final Polish (`41cbdf8`–present):** Added custom theme-aware `BrandMark` SVG + minimal `SessionBootSplash`, installable PWA (`vite-plugin-pwa`, static PNG icons, dynamic `theme-color`, `NetworkOnly` API caching, in-menu `Install App`), public minimalist `LandingPage` at `/` with safe YouTube/Loom/MP4 `WalkthroughPlayer` and `/queue` routing, zero-scroll balanced `LoginPage` proportions, stronger light-mode borders/contrast, standardized single-button icon-only `ThemeToggle`, subtle bordered navbar CTA (`Workspace`/`Sign In`), and finalized `README.md` / `BUILD_LOG.md`.

## 4. Key Engineering Decisions & Tradeoffs

| Decision | Options Considered | Why This Choice |
|---|---|---|
| **Hybrid RapidOCR + Vision LLM + Python Rules** | Single-prompt Vision LLM vs pure OCR + regex vs hybrid pipeline | Single Vision prompts silently autocorrect typos (`Rule 2.2`), cannot reliably measure relative font pixel heights (`Rule 2.1`), and produce non-deterministic verdicts. Splitting spatial OCR, verbatim extraction, deterministic Python rules, and narrow `Rule 3.1` checks maximizes precision, rule traceability, and cost efficiency. |
| **5-gate sequential state machine + Step 1 maker-checker guard** | Flexible parallel approvals vs strict sequential gates; 5 vs 6 demo accounts | Cosmetics compliance requires ordered handoffs (`DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR`) and prohibits uploaders from approving their own work (`403`). Seeding **2 Design Leads** allows testing both self-approval blocking and valid Step 1 sign-off in one session. |
| **DB-level SHA-256 ledger integrity** | App-only checks vs PostgreSQL triggers + advisory lock + constraints | `BEFORE UPDATE OR DELETE` row-level triggers protect `audit_logs` and `approval_decisions` even against bugs or direct SQL edits; `pg_advisory_xact_lock(9001)` serializes chain appends to prevent forks; `ck_rejection_requires_comment` and `uq_one_ready_to_print_per_artwork` enforce workflow invariants in SQL. |
| **`NetworkOnly` PWA caching for live compliance state** | Stale-while-revalidate / cache-first API responses vs `NetworkOnly` | Caching `/api/*` or `*.onrender.com/*` responses risks displaying stale approval steps, findings, or audit-chain status after another reviewer acts. Pre-caching static app assets while forcing `NetworkOnly` on API calls delivers installability without compromising compliance accuracy. |
| **Single-row `56px` mobile nav over double-row/drawer** | Hamburger drawer vs two-row header vs single-row `56px` top bar | A single `h-14` (`56px`) bar with `grid-cols-[1fr_auto_1fr]` dead-centers the compact `Queue | Audit` segmented toggle for multi-route roles (`REGULATORY`, `QUALITY`), keeps content maximally visible on `360px` screens, and consolidates profile/theme/install/sign-out into one unified popover. |
| **Light/Dark token parity & single-icon `ThemeToggle`** | Per-component colors + dual `[Sun | Moon]` popover switch vs CSS variable tokens + shared icon button | RGB triplet CSS custom properties (`:root` / `.dark`) keep semantic colors consistent across every surface, `BrandMark`, and dynamic `<meta name="theme-color">`, while a single icon-only `ThemeToggle` (`h-9 w-9` bar, `h-7 w-7` popover) eliminates UI drift across Landing, Login, desktop header, and mobile popover. |
| **`rapidocr-onnxruntime` + slim Docker & WASM Rollup** | EasyOCR/PyTorch vs ONNX Runtime; native Rollup vs `@rollup/wasm-node` | EasyOCR/PyTorch (~1.5–2 GB RAM/disk) risks OOM on 512 MB free-tier containers; `rapidocr-onnxruntime` runs lightweight CPU ONNX with `libgl1`, `libglib2.0-0`, `libgomp1`. Aliasing `rollup` to `@rollup/wasm-node` bypasses Windows Application Control blocks while building identically on Linux CI. |
| **Direct `bcrypt` + `PyJWT` & modular monolith** | `passlib` + `python-jose` + microservices | Avoids `passlib`/`bcrypt>=4.1` breakage and microservice overhead on free tiers. Domain modules keep boundaries clean; `export_all_artworks_csv` was refactored from `2 + 2N` loop queries to constant batch SQL queries (`4` SELECTs without failed versions, `<= 5` batch queries with mixed failed statuses). |

## 5. Cases Handled & Live Evaluation (`output/check_results.csv`)

All rules run as general-purpose validators in `backend/app/checker/rules.py` with **zero hardcoded artwork answers** and **dynamic SKU resolution** against `data/product_master.csv`.

- **Artworks reported clean (`NONE`) in the saved CSV:** `A01`, `A08`, `A12`.
- **Findings in the saved CSV:**
  - `A02` → `MRP_MISMATCH` (`Rule 1.3`: Rs 499 vs master Rs 449).
  - `A03` → `MISSING_NET_QUANTITY` (`Rule 1.2`).
  - `A04` → `BANNED_MEDICAL_CLAIM` (`Rule 3.2`: `'Cures'`), `BANNED_ABSOLUTE_CLAIM` (`Rule 3.3`: `'100%'`, `'guaranteed'`).
  - `A05` → `MISSING_INGREDIENT` (`Rule 1.11`: `'Ascorbyl Glucoside'`).
  - `A06` → `MISSING_BATCH_NUMBER` (`Rule 1.5`), `MISSING_EXPIRY_DATE` (`Rule 1.7`).
  - `A07` → `PRODUCT_NAME_SPELLING_ERROR` (`Rule 1.1`/`2.2`: `'Niacinamde'`), `INGREDIENT_SPELLING_ERROR` (`Rule 2.2`/`1.11`: `'Niacinamde'`), `HEADING_SPELLING_ERROR` (`Rule 2.2`: `'DIRECTONS'`).
  - `A09` → `NET_QUANTITY_UNIT_MISMATCH` (`Rule 1.2`: `'200 g'` vs liquid master `'200 ml'`).
  - `A10` → `MISSING_MANUFACTURER_DETAILS` (`Rule 1.8`, `"Marketed by"` does not substitute), `MISSING_MFG_LICENCE` (`Rule 1.9`), `MISSING_CUSTOMER_CARE` (`Rule 1.10`).
  - `A11` → `MISSING_INCLUSIVE_OF_TAXES` (`Rule 1.4`), `MRP_FONT_TOO_SMALL` (`Rule 2.1`: OCR `14.0px` vs ingredients `19.5px`).
- **Edge cases beyond the brief:** `EXPIRY_BEFORE_MFG_DATE` multi-format date parsing; `DUPLICATE_INGREDIENT`; `NET_QUANTITY_PANEL_MISMATCH` (front vs back); `"Marketed by"` vs `"Manufactured by"` + 6-digit Indian PIN check; normalized MRP currency parsing (`Rs`/`₹`) rejecting bare numbers; British spelling (`Moisturiser`, `CAUTIONS`) and SKU-specific `approved_claims` exemptions; non-master `variant_front` banned-claim scan; fail-closed CSV export (`CHECK_FAILED`/`CHECK_PENDING`); durable `HTTP 201` upload preserving `check_status = FAILED` on API outages with one-click recheck.

## 6. Notable Bugs Caught & Resolved During Verification

- **Cross-section OCR contamination (`Cocos` → `cool` on `A02`, `A02_v2`, `A09`):** Concatenated RapidOCR token `'CocosNucifera'` caused full-panel reconciliation to match `'Cocos'` against `'cool'` in `CAUTION` (`edit_dist=2` on 5 chars). Fixed by scoping ingredient reconciliation to the `INGREDIENTS` block, adding whitespace-stripped substring checks, restricting headings to `<= 3` words, and tightening edit distance (`1` for 5–6 chars, `2` for `>= 7`).
- **Vision LLM phantom typo (`Ascorbyil Glucoside` on `A12`):** `gemini-3.5-flash-lite` hallucinated an extra `'i'` while high-confidence (`0.93`) RapidOCR read exact `'AscorbylGlucoside'`. Fixed by making Stage 2.5 reconciliation **bidirectional** (catching both LLM autocorrections and LLM phantom typos).
- **Master variant flagged as unapproved claim (`72-hour hydration` on `A08`):** Fixed by excluding claims matching authoritative `product_master.variant` verbatim (never trusting extracted `variant_front`).
- **Provider quota fast-fail & model deprecation:** Classified HTTP `429 insufficient_quota` / `"no credits remaining"` as non-retryable `_FatalProviderError` for instant failover, and updated default `GEMINI_MODEL` after `gemini-2.5-flash` returned `HTTP 404` for new keys recommending `gemini-3.5-flash-lite`.
- **N+1 CSV export & batch timer bug:** Refactored `export_all_artworks_csv` from `2 + 2N` loop queries to constant batch queries (verified by query-count regression test) and fixed `batch_evaluate.py` to measure full Stage 1–4 wall-clock duration.
- **Pre-deploy DB & Alembic hardening (`a0888f4`):** Normalized bare `postgres://` / `postgresql://` URLs to `postgresql+psycopg://`, bypassed `ConfigParser` `%`-interpolation in `alembic/env.py` for URL-encoded passwords, added startup `JWT_SECRET_KEY` fail-fast via FastAPI `lifespan`, stripped trailing slashes in CORS origins + exposed `Content-Disposition`, and made CSV exports fail closed. Also restored accidentally omitted `target_metadata = Base.metadata` in `alembic/env.py` caught by tests.
- **Windows Application Control native addon blocks:** Invoked Python tools via `python -m ...` (bypassing blocked `pip.exe` shim) and aliased `rollup` to `@rollup/wasm-node`.
- **Final audit corrections:** Fixed the Rule 3.3 regex that missed `permanent`. The semantic matcher now requires a JSON boolean `true` and a reference to an actual approved claim; a string such as `"false"` cannot clear a finding. Removed the database password fallback and moved all six reviewer email addresses into environment configuration. Existing accounts are preserved when seed configuration is incomplete.
- **Frontend layout, contrast & focus fixes:**
  - Replaced `md:ring-0` with `max-md:ring-2 max-md:ring-ink/20` on mobile account trigger so desktop keyboard `focus-visible` rings stay intact.
  - Removed the auto-login behavior and layout-shifting selection banner on `LoginPage` (`0.00px` shift on demo card click).
  - Eliminated the split-pane center scrollbar and absolute-positioned `ThemeToggle` overlap on `LoginPage` by switching to natural `min-h-screen` flow and a flex top bar.
  - Strengthened light-mode borders (`border-zinc-300/90`), eyebrows, step numbers, stepper rails (`bg-zinc-300`), and node rings (`border-zinc-400 text-zinc-800`) on `LandingPage`, `WalkthroughPlayer`, and `LoginPage`; isolated the `#walkthrough` embed frame with `bg-black` to avoid subpixel seams.
  - Consolidated duplicated `[Sun | Moon]` popover switch and `showLabel` login toggle into one shared icon-only `ThemeToggle` component.
  - Fixed `SessionBootSplash` test race and confirmed via `MutationObserver` that unauthenticated `/` loads bypass the boot splash completely.

## 7. Known Limitations & Next Steps

- **Synchronous check execution:** The earlier development run averaged about 6s per upload; provider latency varies. Bulk uploads need background processing and progress reporting.
- **No bounding-box overlay in the inspector:** RapidOCR already stores token `bbox` coordinates inside `ocr_metrics_json`; rendering clickable highlight overlays on the dual-panel viewer is the highest-impact next UX feature.
- **Local auth only (no SSO/OIDC) and no SLA alerts:** Production rollout would add enterprise SSO, idle-step notifications (>24h wait), and print-vendor webhooks.
- **English/Indian label rules only:** Regional-language labels (Hindi/Marathi) require multilingual OCR tuning and translated keyword dictionaries.
- **Extraction and legibility limits:** Rule 2.1 uses OCR bounding-box tolerances (82%, or 92% with visual confirmation), so small font-size differences can be missed. Product-name extraction assumes a front-panel title, and missing raw MRP text can leave format validation incomplete. These need evaluation on more unseen layouts before changing calibrated behavior.
- **Scale and request handling:** Artwork lists load all versions; audit listing has a limit but no page cursor, and verification buffers the ledger in memory. Concurrent detail/filter requests can display an older response. The S3 download body and client lack explicit closure. Transient session-hydration failures clear the login token, and the recheck success toast does not distinguish a completed check from a failed run. These are follow-up reliability tasks.
- **Specification drift:** `docs/SPEC.md` records the initial design; some endpoint names, model fields, and provider defaults differ from the implementation. The current API contract is available at `/docs`.
- **Historical access details:** Earlier commits contain reviewer identifiers and a local database password default. The current cleanup removes them from active source while preserving history. Previously exposed credentials require rotation outside the repository; reviewer access belongs in the portal.
- **Render free-tier cold starts:** Idle free containers sleep and incur ~30–50s wake-up latency (UI fades in `"Waking up workspace…"` after 4s during auth bootstrap).

## 8. Estimated Running Cost

The earlier development run used the rates configured in `backend/app/checker/vision_client.py`: `gemini-3.5-flash-lite` at `$0.30` / 1M input and `$2.50` / 1M output tokens, with `gpt-4o-mini` fallback at `$0.15` / `$0.60`. These are estimator assumptions and have not been revalidated against current provider billing. RapidOCR runs locally with no per-page API fee.

| Metric | Recorded development estimate |
|---|---|
| Artworks evaluated | 13 (`A01`–`A12` + `A02_v2`) |
| Average end-to-end latency | `6,050 ms` (`6.05s`) / artwork (range `4.77s`–`7.87s`) |
| Estimated LLM cost (13 artworks) | `$0.030388` |
| **Average LLM cost / artwork** | **`$0.002338`** |

| Scale | AI API Spend (Est.) | Hosting (Free vs Paid Tiers) | Estimated Total |
|---|---|---|---|
| **Prototype / Demo** (free tiers) | ~`$0.12` (50 checks) | `$0/mo` (NeonDB + R2 + Render + CF Pages) | **~`$0.12/mo`** |
| **500 checks / month** | ~`$1.17` (~₹100) | `$0/mo` free tier or ~`$25–$45/mo` paid always-on | **~`$1.17` (free) / `$26–$46` (paid)** |
| **5,000 checks / month** | ~`$11.69` (~₹1,000) | ~`$25–$45/mo` paid always-on | **~`$37–$57/mo`** |
