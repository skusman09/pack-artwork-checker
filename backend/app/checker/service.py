import logging
import time
from collections.abc import Callable
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.artworks.models import Artwork, ArtworkVersion, CheckStatus
from app.audit.service import append_audit_event
from app.auth.models import User
from app.checker.models import CheckFinding, CheckRun, CheckRunStatus
from app.checker.pipeline import run_check_pipeline
from app.checker.schemas import (
    CheckFindingOut,
    CheckPipelineResult,
    CheckRunOut,
    ProductMasterSnapshot,
)
from app.core.storage import get_storage_adapter
from app.products.models import Product

logger = logging.getLogger(__name__)

PipelineFn = Callable[[bytes, ProductMasterSnapshot], CheckPipelineResult]


def _product_to_snapshot(product: Product) -> ProductMasterSnapshot:
    return ProductMasterSnapshot(
        product_code=product.product_code,
        product_name=product.product_name,
        variant=product.variant,
        net_quantity=product.net_quantity,
        mrp_inr=product.mrp_inr,
        ingredients_in_order=list(product.ingredients_in_order),
        approved_claims=list(product.approved_claims),
    )


def run_version_check(
    db: Session,
    version: ArtworkVersion,
    *,
    image_bytes: bytes | None = None,
    actor: User | None = None,
    pipeline_fn: PipelineFn = run_check_pipeline,
) -> CheckRun:
    """Execute the hybrid compliance checker for an artwork version and persist results.

    Guaranteed invariant: NEVER modifies version.workflow_status, current_step_index,
    or current_step_started_at. Gracefully persists CHECK_FAILED on API/runtime errors.
    """
    artwork_product = db.execute(
        select(Artwork, Product)
        .join(Product, Artwork.product_id == Product.id)
        .where(Artwork.id == version.artwork_id)
    ).one_or_none()
    if artwork_product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artwork linked to version '{version.id}' not found.",
        )
    artwork, product = artwork_product
    snapshot = _product_to_snapshot(product)

    start = time.perf_counter()
    try:
        raw_bytes = (
            image_bytes
            if image_bytes is not None
            else get_storage_adapter().read_bytes(version.storage_key)
        )
        result = pipeline_fn(raw_bytes, snapshot)
    except Exception as exc:
        duration_ms = max(0, int((time.perf_counter() - start) * 1000))
        error_message = str(exc).strip()[:2000] or type(exc).__name__
        logger.exception("Check pipeline failed for version %s", version.id)

        check_run = CheckRun(
            version_id=version.id,
            status=CheckRunStatus.FAILED,
            provider_used="none",
            raw_extraction_json=None,
            ocr_metrics_json=None,
            cost_usd_estimate=None,
            duration_ms=duration_ms,
            error_message=error_message,
        )
        db.add(check_run)
        db.flush()

        version.check_status = CheckStatus.FAILED

        append_audit_event(
            db,
            event_type="CHECK_FAILED",
            entity_type="artwork_version",
            entity_id=version.id,
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else None,
            payload={
                "artwork_code": artwork.artwork_code,
                "version_number": version.version_number,
                "check_run_id": check_run.id,
                "error_message": error_message,
                "duration_ms": duration_ms,
            },
        )
        db.commit()
        db.refresh(check_run)
        return check_run

    check_run = CheckRun(
        version_id=version.id,
        status=CheckRunStatus.COMPLETED,
        provider_used=result.provider_used,
        raw_extraction_json=result.raw_extraction_json,
        ocr_metrics_json=result.ocr_metrics.model_dump(mode="json"),
        cost_usd_estimate=result.cost_usd_estimate,
        duration_ms=result.duration_ms,
        error_message=None,
    )
    db.add(check_run)
    db.flush()

    for finding in result.findings:
        db.add(
            CheckFinding(
                check_run_id=check_run.id,
                rule_id=finding.rule_id,
                error_type=finding.error_type,
                severity=finding.severity,
                panel=finding.panel,
                location_hint=finding.location_hint[:255],
                detail=finding.detail,
            )
        )

    version.check_status = result.check_status

    append_audit_event(
        db,
        event_type="CHECK_COMPLETED",
        entity_type="artwork_version",
        entity_id=version.id,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else None,
        payload={
            "artwork_code": artwork.artwork_code,
            "version_number": version.version_number,
            "check_run_id": check_run.id,
            "check_status": result.check_status.value,
            "provider_used": result.provider_used,
            "findings_count": len(result.findings),
            "cost_usd_estimate": str(result.cost_usd_estimate),
            "duration_ms": result.duration_ms,
        },
    )

    db.commit()
    db.refresh(check_run)
    return check_run


def recheck_version_by_id(
    db: Session,
    *,
    version_id: UUID,
    actor: User,
) -> CheckRunOut:
    """Re-run automated checks for an existing version and return serialized CheckRunOut."""
    version = db.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == version_id)
    ).scalar_one_or_none()
    if version is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artwork version '{version_id}' not found.",
        )

    check_run = run_version_check(db, version, actor=actor)
    db.refresh(version)

    findings = db.execute(
        select(CheckFinding).where(CheckFinding.check_run_id == check_run.id)
    ).scalars().all()

    return CheckRunOut(
        id=check_run.id,
        version_id=check_run.version_id,
        status=check_run.status,
        check_status=version.check_status,
        provider_used=check_run.provider_used,
        cost_usd_estimate=check_run.cost_usd_estimate,
        duration_ms=check_run.duration_ms,
        error_message=check_run.error_message,
        created_at=check_run.created_at,
        findings=[CheckFindingOut.model_validate(f) for f in findings],
    )
