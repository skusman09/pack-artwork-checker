# PackGuard — Locked System Specification (`docs/SPEC.md`)

Single source of truth for High-Level Design (HLD) and Low-Level Design (LLD) of **PackGuard** (Pilgrim Track 03: Pack Artwork Checker & Version Tracker).

Aligned strictly with `00-READ-ME-FIRST.md`, `brief.md`, `data/rules.md`, and `data/product_master.csv`.

---

## 1. System Architecture

PackGuard is a **single monorepo (`03-pack-artwork-checker`)** implemented as a **Domain-Based Modular Monolith**:

- **`backend/`**: FastAPI + SQLAlchemy 2.x + Alembic + PostgreSQL 16 + Pytest, deployed on **Render** (free tier friendly, 512 MB RAM budget).
- **`frontend/`**: React (Vite) + Tailwind CSS, deployed on **Cloudflare Pages**.
- **Database**: PostgreSQL 16 (`postgres:16-alpine` locally via Docker Compose; managed Postgres in production).
- **Object Storage**: Pluggable adapter in `app/core/` selected by `STORAGE_BACKEND` (`supabase` | `s3` | `r2` | `local`).
- **Automated Checking Stack**: `rapidocr-onnxruntime` (local CPU, lightweight ONNX) + Vision LLM (`gemini-2.5-flash` primary, `gpt-4o-mini` fallback via HTTP with retries).

```mermaid
flowchart LR
    U["Reviewer Browser"] --> FE["Frontend (React + Vite + Tailwind, Cloudflare Pages)"]
    FE -->|HTTPS / JWT| API["Backend Modular Monolith (FastAPI, Render)"]
    API --> DB[("PostgreSQL 16 (8 Tables + Triggers)")]
    API --> OBJ["Object Storage Adapter (supabase / s3 / r2 / local)"]
    API --> OCR["Stage 1: RapidOCR (ONNX Runtime)"]
    API --> VLLM["Stage 2 & 4: Vision / Claim LLM (Gemini primary, OpenAI fallback)"]
    API --> RULES["Stage 3: Deterministic Python Rules (1.1-3.3 + Bonus)"]
```

### Non-Negotiable Invariants
1. Automated checks **support** human reviewers; they **never** set `workflow_status = 'READY_TO_PRINT'`.
2. Every automated finding **must** cite the rule code it relates to (`1.1`–`3.3`, or bonus rule code).
3. No hardcoded logic or expected answers for `A01`–`A12` (or `A02_v2`).
4. Original Pilgrim pack files (`00-READ-ME-FIRST.md`, `brief.md`, `data/`) remain strictly untouched.
5. Secrets and seeded account passwords come solely from environment variables.

---

## 2. Database Schema (PostgreSQL 16 — 8 Tables)

### Enums
- `user_role`: `DESIGN_LEAD`, `BRAND_MANAGER`, `REGULATORY`, `QUALITY`, `PRINT_VENDOR`
- `workflow_status`: `IN_REVIEW`, `CHANGES_REQUESTED`, `READY_TO_PRINT`, `SUPERSEDED`
- `approval_stage`: `DESIGN_LEAD`, `BRAND_MANAGER`, `REGULATORY`, `QUALITY`, `PRINT_VENDOR`
- `approval_action`: `APPROVE`, `REJECT`
- `check_run_status`: `PENDING`, `RUNNING`, `COMPLETED`, `PARTIAL`, `FAILED`
- `finding_severity`: `ERROR`, `WARNING`, `INFO`
- `finding_panel`: `FRONT`, `BACK`, `BOTH`, `UNKNOWN`
- `finding_source`: `OCR_DETERMINISTIC`, `VISION_LLM`, `RECONCILED`, `SEMANTIC_LLM`

### Table Definitions

1. **`users`**
   - `id` UUID PK
   - `email` TEXT UNIQUE NOT NULL (lowercased)
   - `full_name` TEXT NOT NULL
   - `role` `user_role` NOT NULL
   - `password_hash` TEXT NOT NULL (bcrypt via passlib, `bcrypt<4.1`)
   - `is_active` BOOLEAN NOT NULL DEFAULT TRUE
   - `created_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()

   *Seeded Demo Accounts (6 accounts, password read strictly from `SEED_DEFAULT_PASSWORD` env var)*:
   - Two `DESIGN_LEAD` accounts (enables testing both self-approval blocking when uploader is Design Lead A and valid Step 1 approval by Design Lead B).
   - One account each for `BRAND_MANAGER`, `REGULATORY`, `QUALITY`, and `PRINT_VENDOR`.

2. **`products`** (seeded idempotently from `data/product_master.csv`)
   - `id` UUID PK
   - `product_code` TEXT UNIQUE NOT NULL (e.g., `P1`–`P8`)
   - `product_name` TEXT NOT NULL
   - `variant` TEXT NOT NULL
   - `net_quantity` TEXT NOT NULL (e.g., `30 ml`, `50 g`)
   - `mrp_inr` NUMERIC(10, 2) NOT NULL
   - `ingredients_in_order` JSONB NOT NULL (ordered list of strings)
   - `approved_claims` JSONB NOT NULL (list of strings)
   - `created_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()
   - `updated_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()

3. **`artworks`** (logical artwork identity across versions)
   - `id` UUID PK
   - `artwork_code` TEXT UNIQUE NOT NULL (e.g., `A01`, or user/generated code for new uploads)
   - `product_id` UUID FK → `products(id)` NOT NULL
   - `title` TEXT NOT NULL
   - `created_by_user_id` UUID FK → `users(id)` NOT NULL
   - `created_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()

4. **`artwork_versions`**
   - `id` UUID PK
   - `artwork_id` UUID FK → `artworks(id)` NOT NULL
   - `version_number` INTEGER NOT NULL CHECK (`version_number >= 1`)
   - `original_filename` TEXT NOT NULL
   - `storage_key` TEXT NOT NULL
   - `content_type` TEXT NOT NULL
   - `file_size_bytes` BIGINT NOT NULL
   - `file_sha256` CHAR(64) NOT NULL
   - `image_width` INTEGER NOT NULL
   - `image_height` INTEGER NOT NULL
   - `uploaded_by_user_id` UUID FK → `users(id)` NOT NULL
   - `uploaded_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()
   - `workflow_status` `workflow_status` NOT NULL DEFAULT `'IN_REVIEW'`
   - `current_stage` `approval_stage` NULL (NULL once `CHANGES_REQUESTED`, `READY_TO_PRINT`, or `SUPERSEDED`)
   - `stage_entered_at` TIMESTAMPTZ NULL
   - `ready_to_print_at` TIMESTAMPTZ NULL
   - `superseded_at` TIMESTAMPTZ NULL
   - **Constraint**: `UNIQUE (artwork_id, version_number)`
   - **Partial Unique Index**:
     ```sql
     CREATE UNIQUE INDEX uq_one_ready_to_print_per_artwork
     ON artwork_versions (artwork_id)
     WHERE workflow_status = 'READY_TO_PRINT';
     ```

5. **`check_runs`**
   - `id` UUID PK
   - `artwork_version_id` UUID FK → `artwork_versions(id)` NOT NULL
   - `triggered_by_user_id` UUID FK → `users(id)` NULL (NULL for CLI/batch runs)
   - `status` `check_run_status` NOT NULL
   - `vision_provider` TEXT NULL (`gemini` / `openai` / `none`)
   - `vision_model` TEXT NULL
   - `ocr_engine` TEXT NOT NULL DEFAULT `'rapidocr-onnxruntime'`
   - `ocr_payload_json` JSONB NULL (raw un-autocorrected tokens, bboxes, panel tags, pixel heights)
   - `vision_payload_json` JSONB NULL (verbatim structured extraction JSON)
   - `reconciled_payload_json` JSONB NULL
   - `error_message` TEXT NULL
   - `started_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()
   - `completed_at` TIMESTAMPTZ NULL
   - `duration_ms` INTEGER NULL

6. **`check_findings`**
   - `id` UUID PK
   - `check_run_id` UUID FK → `check_runs(id)` ON DELETE CASCADE NOT NULL
   - `rule_code` TEXT NOT NULL (e.g., `1.1`, `1.2`, ..., `1.12`, `2.1`, `2.2`, `3.1`, `3.2`, `3.3`, `BONUS_EXPIRY_ORDER`, `BONUS_DUP_INGREDIENT`)
   - `error_type` TEXT NOT NULL (UPPER_SNAKE_CASE, e.g., `MISSING_MRP`, `INGREDIENT_ORDER_MISMATCH`)
   - `severity` `finding_severity` NOT NULL
   - `panel` `finding_panel` NOT NULL DEFAULT `'UNKNOWN'`
   - `detail` TEXT NOT NULL
   - `evidence_json` JSONB NULL (expected vs observed values, bbox coords, font pixel heights, matched text)
   - `source` `finding_source` NOT NULL
   - `created_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()

7. **`approval_decisions`** (append-only, immutable via trigger)
   - `id` UUID PK
   - `artwork_version_id` UUID FK → `artwork_versions(id)` NOT NULL
   - `stage` `approval_stage` NOT NULL
   - `decision` `approval_action` NOT NULL
   - `decided_by_user_id` UUID FK → `users(id)` NOT NULL
   - `comment` TEXT NULL
   - `stage_entered_at` TIMESTAMPTZ NOT NULL
   - `decided_at` TIMESTAMPTZ NOT NULL DEFAULT NOW()
   - `stage_duration_seconds` NUMERIC(12, 3) NOT NULL CHECK (`stage_duration_seconds >= 0`)
   - **CHECK Constraint**:
     ```sql
     CONSTRAINT chk_reject_requires_comment
     CHECK (decision <> 'REJECT' OR (comment IS NOT NULL AND btrim(comment) <> ''))
     ```

8. **`audit_logs`** (append-only, immutable via trigger + SHA-256 hash chain)
   - `seq_id` BIGSERIAL UNIQUE NOT NULL (strict linear verification order)
   - `id` UUID PK
   - `event_type` TEXT NOT NULL (e.g., `USER_LOGIN`, `ARTWORK_CREATED`, `VERSION_UPLOADED`, `CHECK_RUN_COMPLETED`, `APPROVAL_RECORDED`, `VERSION_PROMOTED`, `VERSION_SUPERSEDED`)
   - `actor_user_id` UUID FK → `users(id)` NULL
   - `entity_type` TEXT NOT NULL
   - `entity_id` TEXT NOT NULL
   - `payload_json` JSONB NOT NULL
   - `created_at` TIMESTAMPTZ NOT NULL (UTC, microsecond precision)
   - `prev_hash` CHAR(64) NOT NULL
   - `entry_hash` CHAR(64) NOT NULL UNIQUE

### Database-Level Immutability Triggers
Both `audit_logs` and `approval_decisions` are protected by PostgreSQL `BEFORE UPDATE OR DELETE` row-level triggers:

```sql
CREATE OR REPLACE FUNCTION prevent_immutable_table_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only; % operations are forbidden', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_immutable_table_mutation();

CREATE TRIGGER trg_approval_decisions_immutable
BEFORE UPDATE OR DELETE ON approval_decisions
FOR EACH ROW EXECUTE FUNCTION prevent_immutable_table_mutation();
```

---

## 3. SHA-256 Hash Chain Contract (`app/audit/`)

To guarantee sequential, fork-free tamper evidence under concurrent requests:

1. **Advisory Lock**: Every write to `audit_logs` runs inside the mutating DB transaction after acquiring a transaction-scoped PostgreSQL advisory lock:
   ```sql
   SELECT pg_advisory_xact_lock(734092184610293847);
   ```
   (Fixed 64-bit integer namespace dedicated to PackGuard's audit ledger.)
2. **Genesis Hash**: If `audit_logs` is empty, `prev_hash = "0" * 64`. Otherwise, select `entry_hash` from the row with the highest `seq_id`.
3. **UTC Microsecond Timestamp Normalization**: Before hashing and storing, normalize `created_at` to UTC with explicit microsecond formatting:
   ```python
   ts = dt.astimezone(timezone.utc).isoformat(timespec="microseconds")
   ```
   Ensure the exact normalized UTC timestamp is persisted in `TIMESTAMPTZ` and formatted identically during verification so zero precision drift occurs between Python and PostgreSQL.
4. **Canonical JSON Serialization**:
   ```python
   envelope = {
       "event_type": event_type,
       "actor_user_id": str(actor_user_id) if actor_user_id else None,
       "entity_type": entity_type,
       "entity_id": str(entity_id),
       "payload_json": payload_json,
       "created_at": ts,
   }
   canonical = json.dumps(envelope, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
   entry_hash = hashlib.sha256(f"{prev_hash}|{canonical}".encode("utf-8")).hexdigest()
   ```
5. **Chain Verification (`GET /api/audit/verify`)**: Iterates all `audit_logs` ordered by `seq_id ASC`, confirms row 1 starts with `"0" * 64`, each subsequent `prev_hash` equals prior `entry_hash`, and recomputed `entry_hash` matches stored `entry_hash`. Returns `{ "valid": bool, "checked_count": int, "head_hash": str | None, "first_broken_seq_id": int | None, "reason": str | None }`.

---

## 4. 5-Step Approval State Machine (`app/workflow/`)

Ordered sequence (per `data/rules.md` §4):

`DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR`

```mermaid
stateDiagram-v2
    [*] --> IN_REVIEW: Upload v1 / vN (current_stage = DESIGN_LEAD)
    IN_REVIEW --> IN_REVIEW: APPROVE by matching role (non-uploader) advances stage 1->2->3->4
    IN_REVIEW --> CHANGES_REQUESTED: REJECT with non-empty comment (any stage)
    CHANGES_REQUESTED --> [*]: Designer uploads new version v(N+1) -> restarts at Step 1
    IN_REVIEW --> READY_TO_PRINT: APPROVE at Step 5 (PRINT_VENDOR) locks artwork & supersedes prior final
    READY_TO_PRINT --> SUPERSEDED: Newer version approved at Step 5
```

### Guardrails & Failure Responses
- **Wrong role for `current_stage`**: HTTP `403 Forbidden`.
- **Self-approval (`version.uploaded_by_user_id == current_user.id`)**: HTTP `403 Forbidden`.
- **Version not in `IN_REVIEW`**: HTTP `409 Conflict`.
- **Rejection with missing/whitespace-only comment**: HTTP `422 Unprocessable Entity` (and backed by DB `CHECK` constraint `chk_reject_requires_comment`). Sets `workflow_status = 'CHANGES_REQUESTED'`, `current_stage = NULL`.
- **New version upload**: Increments `version_number` sequentially per artwork, starts fresh at `workflow_status = 'IN_REVIEW'`, `current_stage = 'DESIGN_LEAD'`, `stage_entered_at = uploaded_at`.
- **Step 5 (`PRINT_VENDOR`) promotion transaction**:
  1. Acquire row lock on parent artwork: `SELECT id FROM artworks WHERE id = :artwork_id FOR UPDATE`.
  2. Mark any existing `READY_TO_PRINT` version of that artwork as `SUPERSEDED` (`superseded_at = now`).
  3. Set current version to `READY_TO_PRINT` (`current_stage = NULL`, `ready_to_print_at = now`).
  4. Write immutable `approval_decisions` row and hash-chained `audit_logs` entry inside the same transaction.
  5. Enforced by partial unique index `uq_one_ready_to_print_per_artwork` as final DB safety net.
- **Step Timings**: Every decision records `stage_entered_at`, `decided_at`, and `stage_duration_seconds`. Unfinished active stages report live elapsed time since `stage_entered_at`.
- **Automation boundary**: Automated check completion never changes `workflow_status` or `current_stage`.

---

## 5. Hybrid Checker Pipeline — 4 Stages (`app/checker/`)

Designed to combine spatial/un-autocorrected accuracy of local OCR, layout comprehension of a Vision LLM, exactness of deterministic Python rules, and narrow semantic equivalence for marketing claims.

### Stage 1 — Local OCR & Spatial Geometry (`rapidocr-onnxruntime`)
- Splits dual-panel artwork image into `FRONT` and `BACK` regions (layout/whitespace split heuristic suitable for side-by-side panels; degrades gracefully to `UNKNOWN` for single-panel uploads).
- Produces bounding boxes, confidence scores, panel attribution, and **raw un-autocorrected text tokens**.
- Computes **pixel text height** per token/line (especially for MRP, net quantity, and ingredient list block) to drive **Rule 2.1**.
- Preserves raw OCR spellings to catch typos that LLMs often silently autocorrect (**Rule 2.2**).

### Stage 2 — Vision LLM Verbatim Extraction
- Primary provider: `GEMINI_MODEL` (`gemini-2.5-flash`) via HTTP; fallback provider: `OPENAI_MODEL` (`gpt-4o-mini`).
- Uses `tenacity` exponential backoff retries for transient 429/5xx/network errors before falling over to secondary provider.
- Strict JSON schema extraction prompt requiring **verbatim transcription (explicitly prohibiting autocorrection)**:
  - Product name, variant, net quantity, MRP text + numeric value, "Inclusive of all taxes" phrase and proximity to MRP
  - Batch number label/value, manufacturing date, expiry label/date
  - Manufacturer name, full address, PIN code, manufacturing licence number
  - Customer care email and/or phone
  - Ingredients list in exact printed order
  - Directions for use and cautions
  - Front-panel marketing claims list
  - Section headings (to verify spelling under Rule 2.2)

### Stage 3 — Deterministic Python Rules & Reconciliation
Isolated, unit-testable rule modules mapping directly to `data/rules.md`:
- **`rule_1_1`**: Product name matches `products.product_name` (exact normalized match; flag mismatch or missing).
- **`rule_1_2`**: Net quantity present, number + unit matches master exactly, valid unit category (liquids: `ml`/`l`; creams/gels/solids: `g`/`kg`).
- **`rule_1_3`**: MRP formatted as `MRP Rs X` or `MRP ₹X` (allowing minor punctuation/spacing variants) and numeric amount matches `products.mrp_inr`.
- **`rule_1_4`**: `"Inclusive of all taxes"` present and spatially adjacent to MRP.
- **`rule_1_5`**: Batch number present and labelled `"Batch No."`.
- **`rule_1_6`**: Manufacturing date present with month and year.
- **`rule_1_7`**: Expiry present (`"Use before"` or `"Expiry"`) with month and year.
- **`rule_1_8`**: Manufacturer name and full address including 6-digit Indian PIN code.
- **`rule_1_9`**: Manufacturing licence number present.
- **`rule_1_10`**: Customer care details present (email or phone; flag `INFO`/`WARNING` if only one is shown since brief notes "preferably both").
- **`rule_1_11`**: Full ingredient list contains every master ingredient in the exact same order (detect missing, extra, and out-of-order ingredients).
- **`rule_1_12`**: Directions for use AND cautions both present.
- **`rule_2_1`**: MRP and net quantity font pixel height ≥ ingredient list text pixel height (sourced from Stage 1 RapidOCR bounding boxes).
- **`rule_2_2`**: Spelling verification of product name, ingredient names, and section headings using edit-distance/token checks reconciled against **raw Stage 1 OCR tokens** (anti-autocorrect guard: if Vision LLM spells a token cleanly while raw OCR shows a clear typo in the same text region, emit a finding/warning).
- **`rule_3_1`** (deterministic pass): Exact/normalized match against `products.approved_claims`; unmatched claims forwarded to Stage 4.
- **`rule_3_2`**: Banned medical/therapeutic terms (`cure`, `cures`, `treat`, `treatment`, `heal`, `prevent`, `disease`, `medicine`, `clinically proven`), exempted **only** when explicitly present in the SKU's `approved_claims`.
- **`rule_3_3`**: Banned absolute/guarantee terms (`100%`, `guaranteed`, `permanent`, `instant results`, `miracle`).
- **Bonus Deterministic Checks**:
  - `BONUS_EXPIRY_ORDER`: Parsed `expiry_date` must be strictly later than `mfg_date`.
  - `BONUS_DUP_INGREDIENT`: Detect duplicate entries inside the printed ingredient list.

### Stage 4 — Focused LLM Semantic Claim Equivalence (Rule 3.1 Only)
- Triggered **only** for front-panel claims that are neither exact matches to `approved_claims` nor already flagged by Rules `3.2`/`3.3`.
- Sends strictly the SKU's `approved_claims` + the candidate unmatched claim(s) to the LLM with structured JSON output (`equivalent: bool`, `matched_approved_claim: str | null`, `reasoning: str`).
- Minimizes token cost, reduces hallucination surface, and keeps every finding explainable and tied to `rule_code = "3.1"`.

---

## 6. REST API Contract

| Domain | Method & Path | Auth / RBAC | Purpose |
|---|---|---|---|
| System | `GET /health` | Public | Liveness probe (`{"status": "ok"}`) |
| Auth | `POST /api/auth/login` | Public | Email/password login → JWT access token + user profile |
| Auth | `GET /api/auth/me` | Authenticated | Current user info and role |
| Auth | `GET /api/auth/users` | Authenticated | List seeded reviewer roles/names (no password hashes) |
| Products | `GET /api/products` | Authenticated | List product master (`P1`–`P8`) |
| Products | `GET /api/products/{product_code}` | Authenticated | Fetch single SKU master details |
| Artworks | `GET /api/artworks` | Authenticated | List artworks with latest version status, pending stage, and timings |
| Artworks | `POST /api/artworks` | Authenticated | Create artwork + upload initial `v1` image |
| Artworks | `GET /api/artworks/{artwork_id}` | Authenticated | Full artwork detail, version history, decisions, check runs, step timings |
| Artworks | `POST /api/artworks/{artwork_id}/versions` | Authenticated | Upload `v(N+1)` image; restarts workflow at Step 1 (`IN_REVIEW`) |
| Artworks | `GET /api/artwork-versions/{version_id}/file` | Authenticated | Stream/redirect stored artwork image |
| Artworks | `GET /api/artworks/{artwork_id}/export.csv` | Authenticated | Export latest (or specified `?version_id=`) findings in required CSV schema |
| Artworks | `GET /api/reports/check-results.csv` | Authenticated | Export consolidated CSV across artworks |
| Checker | `POST /api/artwork-versions/{version_id}/check` | Authenticated | Run 4-stage hybrid check pipeline; persist `check_runs` + `check_findings` |
| Checker | `GET /api/artwork-versions/{version_id}/checks` | Authenticated | List check runs & rule-linked findings for a version |
| Workflow | `POST /api/artwork-versions/{version_id}/approve` | Role = `current_stage`, non-uploader | Approve current step (Step 5 locks & promotes atomically) |
| Workflow | `POST /api/artwork-versions/{version_id}/reject` | Role = `current_stage`, non-uploader | Reject with required non-empty comment → `CHANGES_REQUESTED` |
| Workflow | `GET /api/workflow/queue` | Authenticated | Items currently awaiting the signed-in user's role + elapsed wait time |
| Audit | `GET /api/audit` | Authenticated | Paginated append-only audit log with filters |
| Audit | `GET /api/audit/verify` | Authenticated | Recompute full SHA-256 chain and report tamper status |

---

## 7. Required Export CSV Schema (`output/check_results.csv`)

Per `brief.md`:
- Header (exact): `artwork,error_type,detail`
- One row per problem found on each artwork (`A01`–`A12`).
- Clean artworks (zero problems) emit exactly **one** row with `error_type` = `NONE` (and a concise summary in `detail`, e.g., `No issues found`).
- `error_type` values use `UPPER_SNAKE_CASE` labels (e.g., `MISSING_MRP`, `NET_QUANTITY_MISMATCH`, `INGREDIENT_ORDER_MISMATCH`, `BANNED_MEDICAL_CLAIM`, `UNAPPROVED_CLAIM`, `FONT_SIZE_VIOLATION`, `SPELLING_ERROR`).
- Note: `A02_v2` is tracked as `A02` version 2 inside the application; Step 3 exports `A01`–`A12` into `output/check_results.csv` via the real pipeline (zero hardcoded rows).
