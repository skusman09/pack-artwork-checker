# PackGuard — Build Log (`BUILD_LOG.md`)

> Submission build log for **Pilgrim AI Intern Build Challenge — Project 03 (Pack Artwork Checker & Version Tracker)**. All metrics below are measured from live runs against the provided sample pack (`A01`–`A12` + `A02_v2`) and automated test suite.

## 1. Problem & Target Users

Before a D2C cosmetics pack goes to print, its flat artwork must clear legal declarations, legibility rules, and marketing-claim restrictions across five sequential teams:

1. **Design Lead** — checks layout, branding, typography, and initiates revisions.
2. **Brand Manager** — verifies product naming, variant copy, pricing, and claims alignment.
3. **Regulatory** — validates statutory Indian cosmetics declarations (`Rules 1.1–1.12`) and prohibited claims (`Rules 3.1–3.3`).
4. **Quality** — confirms batch/expiry formatting, manufacturing licence, ingredient order, and legibility (`Rules 2.1–2.2`).
5. **Print Vendor** — performs the final pre-press check before locking the print-ready master.

Running this over email and WhatsApp creates three concrete failure modes: files get lost and teams lose track of which version is final; handoffs stall for days because reviewers cannot see whose turn it is; and manual eye-checks miss single-field defects (missing net quantity, wrong MRP, `"Marketed by"` substituting for `"Manufactured by"`, or misspelled ingredients) that can stop an entire printed batch from being sold.

**PackGuard** gives every role a shared queue showing what is waiting on them and how long each step took, runs a rule-cited hybrid compliance check in ~6 seconds per upload to assist reviewers, enforces strict role-ordered human signoffs (automation never marks an artwork ready to print), and stores every approval and state change in a tamper-evident, hash-chained audit trail.

## 2. System Architecture & Data Flow

PackGuard is structured as a **single monorepo** using a **Domain-Based Modular Monolith** (`backend/app/` modules: `core`, `auth`, `products`, `artworks`, `workflow`, `checker`, `audit`) paired with a React + Vite SPA (`frontend/`).

```text
+-----------------------+       HTTPS / JWT        +-----------------------------------------+
|   Reviewer Browser    | -----------------------> |      FastAPI Backend (Render Docker)    |
| React 18 + Vite + TW  | <----------------------- |         Modular Monolith (Py 3.12)      |
|  (Cloudflare Pages)   |    JSON / CSV / Auth     | auth | products | artworks | workflow   |
+-----------------------+                          |         checker | audit | core          |
                                                   +----+---------------+---------------+----+
                                                        |               |               |
                        +-------------------------------+               |               +-------------------------------+
                        v                                               v                                               v
        +-------------------------------+            +----------------------------------+            +---------------------------------+
        |        PostgreSQL 16          |            |   Pluggable Object Storage       |            |   4-Stage Hybrid Check Engine   |
        | 8 tables + 7 enums            |            | supabase | s3 | r2 | local       |            | 1. RapidOCR (ONNX, local CPU)   |
        | Immutability triggers         |            | SHA-256 keyed binary storage     |            | 2. Vision LLM (verbatim JSON)   |
        | Advisory-locked SHA-256 chain |            +----------------------------------+            | 2.5 Bidirectional Reconciler    |
        | Partial unique FINAL index    |                                                            | 3. Deterministic Rules (1.1-3.3)|
        +-------------------------------+                                                            | 4. Selective Claim LLM (3.1)    |
                                                                                                     +---------------------------------+
```

### Upload-to-Print Data Flow
1. **Upload & Persist (`POST /api/artworks/upload`):** Validates MIME/size (PNG/JPEG, <=10 MB) and decodes via Pillow, hashes bytes (`SHA-256`), uploads to object storage, inserts `artwork_versions` starting at `IN_REVIEW` Step 1 (`DESIGN_LEAD`), appends `VERSION_UPLOADED` to `audit_logs`, and commits durably **before** calling any external AI service.
2. **4-Stage Hybrid Check:** Runs `RapidOCR` (Stage 1: panel split, raw tokens, pixel font heights) → Vision LLM (Stage 2: verbatim JSON via Gemini primary with automatic OpenAI failover) → Bidirectional Reconciler (Stage 2.5: catches both silent LLM autocorrections and LLM phantom typos) → Deterministic Python Rules (Stage 3: `1.1–1.12`, `2.1–2.2`, `3.2–3.3`, bonus checks) → Selective Claim Matcher (Stage 4: batched LLM semantic check strictly for unmatched non-banned `Rule 3.1` claims).
3. **Human 5-Step Signoff (`POST /api/versions/{id}/approve|reject`):** Enforces role order (`DESIGN_LEAD` → `BRAND_MANAGER` → `REGULATORY` → `QUALITY` → `PRINT_VENDOR`), blocks uploader self-approval (`403`), requires non-empty rejection comments (`422` + DB `CHECK`), records per-step turnaround seconds, and at Step 5 atomically locks the parent artwork (`FOR UPDATE`), marks prior finals `SUPERSEDED`, and promotes the new version to `READY_TO_PRINT`.
4. **Tamper-Evident Audit & Export:** Every state change writes an immutable `audit_logs` entry inside the same transaction, serialized with `pg_advisory_xact_lock`. Reviewers can run `GET /api/audit/verify` at any time to recompute the full chain, or export compliant CSV reports matching `artwork,error_type,detail`.

## 3. Key Engineering Decisions

| Decision | Options Considered | Why This Choice |
|---|---|---|
| **Hybrid RapidOCR + Vision LLM + Python Rules** | Single-prompt Vision LLM vs pure OCR + regex vs hybrid pipeline | Single Vision LLM prompts silently autocorrect typos (breaking Rule 2.2), cannot reliably measure relative font pixel heights (Rule 2.1), and produce inconsistent verdicts. Separating spatial OCR, verbatim extraction, deterministic Python rule code, and narrow Rule 3.1 semantic checks maximizes accuracy, explainability, rule citations, and auditability at minimal token cost. |
| **Database-level integrity guarantees** | Application-level checks only vs DB triggers + locks + constraints | PostgreSQL `BEFORE UPDATE OR DELETE` row-level triggers protect both `audit_logs` and `approval_decisions` even against bugs or direct SQL edits. A transaction-scoped `pg_advisory_xact_lock` prevents concurrent SHA-256 chain forks. `ck_rejection_requires_comment` enforces rejection reasons in SQL. `uq_one_ready_to_print_per_artwork` partial unique index plus `SELECT ... FOR UPDATE` at Step 5 guarantees at most one final version per artwork. |
| **`rapidocr-onnxruntime` + slim Docker (`libgl1`)** | EasyOCR / PyTorch vs Tesseract vs RapidOCR (ONNX Runtime) | EasyOCR pulls PyTorch (~1.5–2 GB disk/RAM), risking OOM crashes on 512 MB free-tier containers. `rapidocr-onnxruntime` runs lightweight ONNX models on CPU with fast startup and minimal OS deps (`libgl1`, `libglib2.0-0`, `libgomp1`) in `python:3.12-slim`. |
| **Direct `bcrypt` + `PyJWT`** | `passlib[bcrypt]` + `python-jose` vs direct `bcrypt` + `PyJWT` | `passlib 1.7.4` breaks on `bcrypt>=4.1` (`__about__` removal) and `python-jose` carries legacy Python 3.12+ maintenance friction. Direct `bcrypt>=4.1.0` and `PyJWT>=2.9.0` are simpler, maintained, and smaller. |
| **`@rollup/wasm-node` alias for Vite** | Native Rollup binary vs WASM Rollup | Windows Application Control blocked the native `rollup.win32-x64-msvc.node` addon during local builds. Aliasing `rollup` to `npm:@rollup/wasm-node@^4.71.1` works identically across Windows dev machines and Cloudflare Pages Linux CI with zero code changes. |
| **6 seeded demo accounts (2 Design Leads)** | 5 accounts (1 per role) vs 6 accounts (2 `DESIGN_LEAD`) | Because uploaders are blocked from approving their own artwork (`403`), seeding two Design Leads lets reviewers verify **both** self-approval blocking (Design Lead 1 uploads and is blocked) and valid Step 1 signoff (Design Lead 2 approves) in one end-to-end flow. |
| **Modular Monolith + Batch SQL Loading** | Microservices vs modular monolith | Microservices add deployment cost and latency on free tiers without helping a small compliance team. Domain modules under `backend/app/` keep clear boundaries. During our Step 6 audit, `export_all_artworks_csv` was refactored from `2 + 2N` loop queries to a constant `4` batch SQL queries (verified by a query-count regression test). |

## 4. Cases Handled (Including Edge Cases Beyond the Brief)

All rules are implemented as isolated, general-purpose validators in `backend/app/checker/rules.py` with **zero hardcoded artwork answers** and **dynamic SKU resolution** against `data/product_master.csv`.

### Sample Pack Evaluation (`output/check_results.csv`)
Live evaluation ran all 12 numbered artworks (`A01`–`A12`) plus revised `A02_v2` end-to-end through the real pipeline (`gemini-3.5-flash-lite`), producing **20 finding/status rows** in `output/check_results.csv`:

- **Clean packs (`NONE`):** `A01`, `A08`, `A12` — 0 false alarms.
- **Defective packs caught (100% of pack defects):**
  - `A02` → `MRP_MISMATCH` (`Rule 1.3`: Rs 499 vs master Rs 449).
  - `A02_v2` (revised v2) → `PASS`, 0 findings (`MRP_MISMATCH` resolved).
  - `A03` → `MISSING_NET_QUANTITY` (`Rule 1.2`).
  - `A04` → `BANNED_MEDICAL_CLAIM` (`Rule 3.2`: `'Cures'`), `BANNED_ABSOLUTE_CLAIM` (`Rule 3.3`: `'100%'`, `'guaranteed'`).
  - `A05` → `MISSING_INGREDIENT` (`Rule 1.11`: `'Ascorbyl Glucoside'`).
  - `A06` → `MISSING_BATCH_NUMBER` (`Rule 1.5`), `MISSING_EXPIRY_DATE` (`Rule 1.7`).
  - `A07` → `PRODUCT_NAME_SPELLING_ERROR` (`Rule 1.1`/`2.2`: `'Niacinamde'`), `INGREDIENT_SPELLING_ERROR` (`Rule 2.2`/`1.11`: `'Niacinamde'`), `HEADING_SPELLING_ERROR` (`Rule 2.2`: `'DIRECTONS'`).
  - `A09` → `NET_QUANTITY_UNIT_MISMATCH` (`Rule 1.2`: `'200 g'` vs liquid master `'200 ml'`).
  - `A10` → `MISSING_MANUFACTURER_DETAILS` (`Rule 1.8`, explicitly noting `'Marketed by'` does not substitute), `MISSING_MFG_LICENCE` (`Rule 1.9`), `MISSING_CUSTOMER_CARE` (`Rule 1.10`).
  - `A11` → `MISSING_INCLUSIVE_OF_TAXES` (`Rule 1.4`), `MRP_FONT_TOO_SMALL` (`Rule 2.1`: OCR `14.0px` vs ingredients `19.5px`).

### Edge Cases Handled Beyond the Brief
- **`expiry <= mfg_date` validation:** Parses `MM/YYYY`, `MM-YYYY`, `MM.YYYY`, `MM/YY`, and `Mon YYYY` and emits `EXPIRY_BEFORE_MFG_DATE` when expiry is not strictly after manufacturing date.
- **Duplicate ingredients (`DUPLICATE_INGREDIENT`):** Flags repeated ingredient entries within the printed list.
- **Front vs back net-quantity mismatch (`NET_QUANTITY_PANEL_MISMATCH`):** Cross-checks both panels independently against each other and against master units (`ml`/`l` liquids vs `g`/`kg` creams/gels/solids).
- **`"Marketed by"` vs `"Manufactured by"` distinction:** Vision prompt and `Rule 1.8` explicitly isolate `"Marketed by"` so brand-office addresses cannot falsely satisfy the statutory manufacturer requirement (plus 6-digit Indian PIN code validation).
- **Price formatting & currency normalization:** Accepts `MRP Rs 499`, `MRP Rs. 499.00`, `MRP ₹499`, and `₹499/-` equivalently (`499.00 == 499`) while rejecting unprefixed numbers (`MRP 499`).
- **Valid British spellings & SKU-specific claim exemptions:** Accepts `Moisturiser` and `CAUTIONS`/`CAUTION` without false spelling errors; exempts `Rule 3.2`/`3.3` terms (such as `Clinically proven` or `Dermatologically tested`) **only** when verbatim-listed in that SKU's `approved_claims`.
- **Resilient `FAILED` check state on API outage:** Upload commits durably (`HTTP 201`) **before** invoking RapidOCR/Vision LLM. If external providers time out or fail, the version is preserved with `check_status = FAILED`, an immutable `CHECK_FAILED` audit event is logged, and reviewers can recover with one click (`POST /api/versions/{id}/recheck`) without re-uploading.

## 5. What Didn't Work & Where AI Was Corrected

1. **Cross-section OCR contamination (`Cocos` → `cool`):** On `A02`, `A02_v2`, and `A09`, RapidOCR concatenated `"Cocos Nucifera"` into `'CocosNucifera'`, leaving exact `"cocos"` missing from word tokens. The initial full-panel reconciler matched `'Cocos'` against `'cool'` from the `CAUTION` block (`"Store in a cool, dry place."`, `edit_dist=2` on a 5-char word), corrupting a valid ingredient. **Fix:** Scoped ingredient reconciliation strictly to the `INGREDIENTS` section block (`extract_ingredients_block_tokens`), added whitespace-stripped substring confirmation (`word_lower in compact_text`), restricted heading checks to short heading lines (`<= 3` words), and tightened edit distance to `1` for 5–6 char words (`2` only for `>= 7` chars).
2. **Vision LLM phantom typo (`Ascorbyil Glucoside` on `A12`):** `gemini-3.5-flash-lite` hallucinated an extra `'i'` in `'Ascorbyl Glucoside'`, even though high-confidence (`0.93`) RapidOCR read exact `'AscorbylGlucoside'`. **Fix:** Upgraded Stage 2.5 reconciliation to **bidirectional** — Direction A catches silent LLM autocorrections (OCR typo vs clean Vision word), and Direction B catches LLM phantom typos (Vision typo vs high-confidence `>= 0.80` section-scoped OCR exact master word).
3. **Master variant subtitle flagged as unapproved claim (`72-hour hydration` on `A08`):** Gemini placed the SKU's authoritative `variant` subtitle (`72-hour hydration`) inside `claims_found`, creating a false `UNAPPROVED_CLAIM`. **Fix:** Excluded claims matching `product_master.variant` verbatim (never trusting extracted `variant_front`, so unauthorized claims placed in a pack subtitle are still flagged).
4. **Provider quota fast-fail & model deprecation:** HTTP `429 insufficient_quota` on a fallback provider originally wasted 3 exponential-backoff retry cycles before failing over. Also, `gemini-2.5-flash` returned `HTTP 404` for new API keys recommending `gemini-3.5-flash-lite`. **Fix:** Classified quota-exhaustion errors as non-retryable `_FatalProviderError` for instant failover, and updated default `GEMINI_MODEL` to `gemini-3.5-flash-lite`.
5. **Windows Application Control native addon blocks:** Local Windows policy blocked both the `pip.exe` shim and Rollup's native `.node` binary. **Fix:** Standardized Python commands on `python -m ...` and aliased `rollup` to `@rollup/wasm-node` in `frontend/package.json`.
6. **Batch runner timing bug & `export_all_artworks_csv` N+1 query:** An early version of `batch_evaluate.py` timed only Stage 2.5–4 instead of full wall-clock time; fixed to measure Stage 1–4 end to end. During Step 6 review, `export_all_artworks_csv` was found executing `2 + 2N` SQL queries inside a loop and refactored to constant `4` batch queries.

## 6. Known Limitations & Next Steps

- **Synchronous check execution (~6s/upload):** Running RapidOCR + Vision LLM inside the upload HTTP request works well for single uploads, but bulk multi-SKU uploads should move to async background workers (Celery/ARQ + Redis) with SSE or WebSocket progress updates.
- **No bounding-box overlay on the image viewer:** RapidOCR already stores token coordinates (`bbox`) inside `ocr_metrics_json`; rendering clickable highlight rectangles on the split-view inspector is the highest-impact UX next step.
- **Local auth only (no SSO/OIDC) and no push alerts:** Production rollout would add enterprise SSO (Google/Okta), email/Slack SLA alerts when an artwork waits >24 hours on a role, and webhook notifications for print vendors.
- **Single-language pack rules:** Current rules handle English/Indian cosmetics packs (`Rules 1.1–3.3`); extending to regional-language labels (Hindi/Marathi) requires multilingual OCR tuning and translated keyword dictionaries.
- **Render free-tier cold starts:** Free containers spin down when idle; first request after sleep incurs ~30–50s wake-up latency.

## 7. Estimated Running Cost

### Measured Live Evaluation (`gemini-3.5-flash-lite`)
Pricing basis: `$0.30` / 1M input tokens, `$2.50` / 1M output tokens (published Gemini Developer API rates; OpenAI `gpt-4o-mini` fallback is `$0.15` / `$0.60` per 1M tokens).

| Metric | Measured Value |
|---|---|
| Artworks evaluated | 13 (`A01`–`A12` + `A02_v2`) |
| Average end-to-end latency | `6,050 ms` (`6.05s`) / artwork (range `4.77s`–`7.87s`) |
| Total LLM cost (13 artworks) | `$0.030388` |
| **Average LLM cost / artwork** | **`$0.002338`** |

### Projected Monthly Cost

| Scale | AI API Spend (Est.) | Hosting (Supabase + Render + Cloudflare Pages) | Estimated Total |
|---|---|---|---|
| **Prototype / Demo** (free tiers) | ~`$0.12` (50 checks) | `$0/mo` | **~`$0.12/mo`** |
| **500 checks / month** | ~`$1.17` (~₹100) | `$0/mo` free tier or ~`$25–$45/mo` paid (no cold starts) | **~`$1.17` (free tier) / `$26–$46` (paid)** |
| **5,000 checks / month** | ~`$11.69` (~₹1,000) | ~`$25–$45/mo` paid always-on tiers | **~`$37–$57/mo`** |

RapidOCR runs locally on CPU inside the backend container with **zero per-page OCR fee**, keeping marginal cost dominated solely by the concise JSON Vision extraction and selective Stage 4 claim check.
