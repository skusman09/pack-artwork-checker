import time
from collections.abc import Callable
from decimal import Decimal

from app.artworks.models import CheckStatus
from app.checker.claim_matcher import match_claims_semantically
from app.checker.ocr_engine import run_ocr
from app.checker.reconciler import reconcile_extraction
from app.checker.rules import (
    ALL_RULES,
    build_unapproved_claim_findings,
    evaluate_claims_deterministic,
    rule_3_claims,
)
from app.checker.schemas import (
    CheckPipelineResult,
    ClaimMatchResult,
    FindingDTO,
    OcrMetrics,
    ProductMasterSnapshot,
    VisionExtractionResult,
)
from app.checker.vision_client import extract_pack_data

OcrFn = Callable[[bytes], OcrMetrics]
VisionFn = Callable[[bytes], VisionExtractionResult]
ClaimMatcherFn = Callable[[list[str], list[str]], ClaimMatchResult]


def run_check_pipeline(
    image_bytes: bytes,
    product_master: ProductMasterSnapshot,
    *,
    ocr_fn: OcrFn | None = None,
    vision_fn: VisionFn | None = None,
    claim_matcher_fn: ClaimMatcherFn | None = None,
) -> CheckPipelineResult:
    """Execute the 4-stage hybrid pack checker pipeline on raw image bytes."""
    start = time.perf_counter()

    resolved_ocr = ocr_fn or run_ocr
    resolved_vision = vision_fn or extract_pack_data
    resolved_matcher = claim_matcher_fn or match_claims_semantically

    # Stage 1: RapidOCR spatial bounding boxes & raw un-autocorrected tokens.
    ocr_metrics = resolved_ocr(image_bytes)

    # Stage 2: Vision LLM strict verbatim JSON extraction.
    vision_result = resolved_vision(image_bytes)
    total_cost: Decimal = vision_result.cost_usd_estimate

    # Stage 2.5: Anti-autocorrect reconciliation against high-confidence OCR tokens.
    reconciled, reconciliation_notes = reconcile_extraction(
        vision_result.extracted, ocr_metrics, product_master
    )
    ocr_metrics = ocr_metrics.model_copy(update={"reconciliation_notes": reconciliation_notes})

    # Stage 3: Isolated deterministic rules (Rules 1.1 through 3.3).
    findings: list[FindingDTO] = []
    for rule_fn in ALL_RULES:
        if rule_fn is rule_3_claims:
            continue
        findings.extend(rule_fn(reconciled, ocr_metrics, product_master))

    claim_findings, unmatched_claims = evaluate_claims_deterministic(reconciled, product_master)
    findings.extend(claim_findings)

    # Stage 4: Focused LLM semantic claim equivalence check (Rule 3.1 only).
    if unmatched_claims:
        match_result = resolved_matcher(
            [c.text for c in unmatched_claims],
            product_master.approved_claims,
        )
        total_cost += match_result.cost_usd_estimate
        findings.extend(
            build_unapproved_claim_findings(
                unmatched_claims,
                match_result.verdicts,
                product_master,
            )
        )

    duration_ms = max(0, int((time.perf_counter() - start) * 1000))
    check_status = CheckStatus.PASS if not findings else CheckStatus.ISSUES_FOUND

    return CheckPipelineResult(
        extracted=reconciled,
        ocr_metrics=ocr_metrics,
        findings=findings,
        provider_used=vision_result.provider_used,
        cost_usd_estimate=total_cost.quantize(Decimal("0.000001")),
        duration_ms=duration_ms,
        raw_extraction_json=vision_result.raw_json,
        check_status=check_status,
    )
