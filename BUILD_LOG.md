# PackGuard — Build Log (`BUILD_LOG.md`)

> Progressive submission log following the 7 required sections from `00-READ-ME-FIRST.md`. Updated across implementation steps.

## 1. Problem & Target Users

_To be completed after core flows are built (Step 5). Will summarize Pilgrim's pre-print pack artwork review bottleneck across Design, Brand, Regulatory, Quality, and Print Vendor teams._

## 2. System Architecture & Data Flow

_To be completed in Step 5 with final deployed diagram matching `docs/SPEC.md` (React/Vite on Cloudflare Pages, FastAPI Modular Monolith on Render, PostgreSQL 16, Object Storage, RapidOCR + Vision LLM)._

## 3. Key Engineering Decisions

_To be completed progressively across Steps 2–5 (hybrid RapidOCR + Vision LLM + deterministic rules, DB immutability triggers + SHA-256 hash chain, `rapidocr-onnxruntime` for 512 MB RAM budget, 6 seeded accounts)._

## 4. Cases Handled (Including Edge Cases Beyond the Brief)

_To be completed in Step 3 after running the checker pipeline across `A01`–`A12`, `A02_v2`, and unseen uploads (including bonus checks: expiry > mfg date, duplicate ingredients, unit category mismatch)._

## 5. What Didn't Work & Where AI Was Corrected

_To be completed progressively from `docs/ENGINEERING_JOURNAL.md`._

## 6. Known Limitations & Next Steps

_To be completed prior to submission (Step 5)._

## 7. Estimated Running Cost

_To be completed after measuring Vision LLM + claim-equivalence token usage per artwork run in Step 3 (free-tier hosting breakdown + per-run API spend)._
