import csv
import hashlib
import io
import re
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.artworks.models import Artwork, ArtworkVersion, CheckStatus, WorkflowStatus
from app.artworks.schemas import (
    ArtworkDetailResponse,
    ArtworkSummaryResponse,
    ArtworkUploadResponse,
    ArtworkVersionDetailResponse,
    CheckFindingResponse,
    CheckRunDetailResponse,
)
from app.audit.service import append_audit_event
from app.auth.models import User, UserRole
from app.checker.models import CheckFinding, CheckRun, CheckRunStatus
from app.checker.service import run_version_check
from app.core.storage import get_storage_adapter
from app.products.models import Product
from app.products.schemas import ProductResponse
from app.workflow.constants import (
    get_required_role,
    get_role_label,
    get_workflow_status_label,
)
from app.workflow.models import ApprovalDecision
from app.workflow.schemas import ApprovalDecisionResponse

ALLOWED_MIME_TYPES: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
}
ALLOWED_PIL_FORMATS: dict[str, str] = {
    "PNG": "png",
    "JPEG": "jpg",
}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
_ARTWORK_CODE_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
CSV_HEADERS = ("artwork", "error_type", "detail")


def _validate_and_read_image(file: UploadFile) -> tuple[bytes, str, str]:
    raw_content_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    if raw_content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Unsupported file type '{raw_content_type or 'unknown'}'. "
                "Allowed types: image/png, image/jpeg."
            ),
        )

    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file is empty.",
        )
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file exceeds the 10 MB size limit.",
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            img_format = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded file is not a valid PNG or JPEG image.",
        )

    if img_format not in ALLOWED_PIL_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Decoded image format '{img_format or 'unknown'}' is not supported; use PNG or JPEG.",
        )

    ext = ALLOWED_PIL_FORMATS[img_format]
    canonical_mime = "image/png" if img_format == "PNG" else "image/jpeg"
    return data, canonical_mime, ext


def _normalize_artwork_code(artwork_code: str | None) -> str:
    if artwork_code is None or not artwork_code.strip():
        return f"ART-{uuid.uuid4().hex[:8].upper()}"
    cleaned = artwork_code.strip()
    if ".." in cleaned or not _ARTWORK_CODE_PATTERN.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "artwork_code must be 1-64 characters using letters, digits, '.', '_', or '-' "
                "without '..' or path separators."
            ),
        )
    return cleaned


def upload_artwork_version(
    db: Session,
    *,
    file: UploadFile,
    product_code: str,
    artwork_code: str | None,
    title: str | None,
    uploader: User,
    run_check: bool = True,
) -> ArtworkUploadResponse:
    """Validate, store, and register a new artwork version starting fresh at Step 1."""
    data, content_type, ext = _validate_and_read_image(file)

    normalized_product_code = product_code.strip().upper()
    product = db.execute(
        select(Product).where(Product.product_code == normalized_product_code)
    ).scalar_one_or_none()
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{normalized_product_code}' not found.",
        )

    code = _normalize_artwork_code(artwork_code)
    artwork = db.execute(
        select(Artwork).where(Artwork.artwork_code == code).with_for_update()
    ).scalar_one_or_none()

    created_new_artwork = False
    if artwork is not None:
        if artwork.product_id != product.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Artwork '{code}' is already linked to a different product.",
            )
        max_version = db.execute(
            select(func.coalesce(func.max(ArtworkVersion.version_number), 0)).where(
                ArtworkVersion.artwork_id == artwork.id
            )
        ).scalar_one()
        next_version = int(max_version) + 1
    else:
        clean_title = title.strip() if title and title.strip() else f"{product.product_name} ({code})"
        artwork = Artwork(
            artwork_code=code,
            product_id=product.id,
            title=clean_title,
            created_by=uploader.id,
        )
        db.add(artwork)
        db.flush()
        next_version = 1
        created_new_artwork = True

    file_sha256 = hashlib.sha256(data).hexdigest()
    storage_key = f"artworks/{artwork.artwork_code}/v{next_version}_{file_sha256[:12]}.{ext}"
    file_url = get_storage_adapter().upload_bytes(
        storage_key=storage_key,
        data=data,
        content_type=content_type,
    )

    now = datetime.now(timezone.utc)
    # Every newly uploaded version starts fresh at Step 1 (DESIGN_LEAD).
    # Automated checks never modify workflow_status or current_step_index.
    version = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=next_version,
        file_url=file_url,
        storage_key=storage_key,
        file_sha256=file_sha256,
        uploaded_by=uploader.id,
        workflow_status=WorkflowStatus.IN_REVIEW,
        current_step_index=1,
        current_step_started_at=now,
        check_status=CheckStatus.PENDING,
        created_at=now,
    )
    db.add(version)
    db.flush()

    if created_new_artwork:
        append_audit_event(
            db,
            event_type="ARTWORK_CREATED",
            entity_type="artwork",
            entity_id=artwork.id,
            actor_id=uploader.id,
            actor_role=uploader.role,
            payload={
                "artwork_code": artwork.artwork_code,
                "product_code": product.product_code,
                "title": artwork.title,
            },
        )

    append_audit_event(
        db,
        event_type="VERSION_UPLOADED",
        entity_type="artwork_version",
        entity_id=version.id,
        actor_id=uploader.id,
        actor_role=uploader.role,
        payload={
            "artwork_code": artwork.artwork_code,
            "product_code": product.product_code,
            "version_number": version.version_number,
            "file_sha256": file_sha256,
            "storage_key": storage_key,
            "size_bytes": len(data),
            "content_type": content_type,
        },
    )

    db.commit()
    db.refresh(version)

    if run_check:
        run_version_check(db, version, image_bytes=data, actor=uploader)
        db.refresh(version)

    return ArtworkUploadResponse(
        artwork_id=artwork.id,
        artwork_code=artwork.artwork_code,
        product_code=product.product_code,
        title=artwork.title,
        version_id=version.id,
        version_number=version.version_number,
        file_url=version.file_url,
        storage_key=version.storage_key,
        file_sha256=version.file_sha256,
        workflow_status=version.workflow_status,
        current_step_index=version.current_step_index,
        waiting_on_role=get_required_role(version.current_step_index),
        check_status=version.check_status,
        created_at=version.created_at,
    )


def _compute_waiting_seconds(version: ArtworkVersion, now: datetime) -> int | None:
    if version.workflow_status != WorkflowStatus.IN_REVIEW or version.current_step_started_at is None:
        return None
    return max(0, int((now - version.current_step_started_at).total_seconds()))


def _latest_completed_run_ids_by_version(
    db: Session, version_ids: list[UUID]
) -> dict[UUID, UUID]:
    if not version_ids:
        return {}

    completed_runs = db.execute(
        select(CheckRun.id, CheckRun.version_id, CheckRun.created_at)
        .where(
            CheckRun.version_id.in_(version_ids),
            CheckRun.status == CheckRunStatus.COMPLETED,
        )
        .order_by(CheckRun.version_id.asc(), CheckRun.created_at.desc())
    ).all()

    latest_run_by_version: dict[UUID, UUID] = {}
    for run_id, version_id, _ in completed_runs:
        latest_run_by_version.setdefault(version_id, run_id)
    return latest_run_by_version


def _latest_failed_run_errors_by_version(
    db: Session, version_ids: list[UUID]
) -> dict[UUID, str | None]:
    if not version_ids:
        return {}

    failed_runs = db.execute(
        select(CheckRun.version_id, CheckRun.error_message, CheckRun.created_at)
        .where(
            CheckRun.version_id.in_(version_ids),
            CheckRun.status == CheckRunStatus.FAILED,
        )
        .order_by(CheckRun.version_id.asc(), CheckRun.created_at.desc())
    ).all()

    latest_errors: dict[UUID, str | None] = {}
    for version_id, error_message, _ in failed_runs:
        latest_errors.setdefault(version_id, error_message)
    return latest_errors


def _format_version_csv_rows(
    *,
    artwork_code: str,
    check_status: CheckStatus,
    completed_run_id: UUID | None,
    findings: list[CheckFinding],
    failed_error_message: str | None = None,
) -> list[tuple[str, str, str]]:
    """Fail-closed CSV formatter: emit NONE only when check_status is PASS with 0 findings."""
    if check_status == CheckStatus.FAILED:
        reason = (failed_error_message or "").strip() or "Unknown error"
        return [(artwork_code, "CHECK_FAILED", f"Automated check failed: {reason}")]
    if check_status == CheckStatus.PENDING or completed_run_id is None:
        return [
            (
                artwork_code,
                "CHECK_PENDING",
                "Automated compliance check has not completed yet.",
            )
        ]
    if findings:
        return [(artwork_code, finding.error_type, finding.detail) for finding in findings]
    if check_status == CheckStatus.PASS:
        return [(artwork_code, "NONE", "No compliance issues found.")]
    return [
        (
            artwork_code,
            "CHECK_PENDING",
            "Automated compliance check has not completed yet.",
        )
    ]


def _latest_completed_findings_counts(
    db: Session, version_ids: list[UUID]
) -> dict[UUID, int]:
    latest_run_by_version = _latest_completed_run_ids_by_version(db, version_ids)
    if not latest_run_by_version:
        return {}

    counts_rows = db.execute(
        select(CheckFinding.check_run_id, func.count(CheckFinding.id))
        .where(CheckFinding.check_run_id.in_(list(latest_run_by_version.values())))
        .group_by(CheckFinding.check_run_id)
    ).all()
    count_by_run = {run_id: int(cnt) for run_id, cnt in counts_rows}
    return {
        version_id: count_by_run.get(run_id, 0)
        for version_id, run_id in latest_run_by_version.items()
    }


def list_artworks(
    db: Session,
    *,
    current_user: User,
    workflow_status: WorkflowStatus | None = None,
    waiting_on_role: UserRole | None = None,
    my_turn: bool = False,
) -> list[ArtworkSummaryResponse]:
    """List artworks with latest version state, wait times, findings count, and RBAC queue flags."""
    rows = db.execute(
        select(Artwork, Product)
        .join(Product, Artwork.product_id == Product.id)
        .order_by(Artwork.artwork_code.asc())
    ).all()
    if not rows:
        return []

    artwork_ids = [artwork.id for artwork, _ in rows]
    versions = db.execute(
        select(ArtworkVersion)
        .where(ArtworkVersion.artwork_id.in_(artwork_ids))
        .order_by(ArtworkVersion.artwork_id.asc(), ArtworkVersion.version_number.desc())
    ).scalars().all()

    versions_by_artwork: dict[UUID, list[ArtworkVersion]] = defaultdict(list)
    for version in versions:
        versions_by_artwork[version.artwork_id].append(version)

    latest_version_ids = [
        versions_by_artwork[artwork.id][0].id
        for artwork, _ in rows
        if versions_by_artwork.get(artwork.id)
    ]
    findings_counts = _latest_completed_findings_counts(db, latest_version_ids)

    now = datetime.now(timezone.utc)
    summaries: list[ArtworkSummaryResponse] = []

    for artwork, product in rows:
        art_versions = versions_by_artwork.get(artwork.id, [])
        if not art_versions:
            continue

        latest = art_versions[0]
        ready_version = next(
            (v for v in art_versions if v.workflow_status == WorkflowStatus.READY_TO_PRINT),
            None,
        )
        required_role = (
            get_required_role(latest.current_step_index)
            if latest.workflow_status == WorkflowStatus.IN_REVIEW
            else None
        )
        can_act = (
            latest.workflow_status == WorkflowStatus.IN_REVIEW
            and required_role == current_user.role
            and latest.uploaded_by != current_user.id
        )

        if workflow_status is not None and latest.workflow_status != workflow_status:
            continue
        if waiting_on_role is not None and required_role != waiting_on_role:
            continue
        if my_turn and not can_act:
            continue

        summaries.append(
            ArtworkSummaryResponse(
                id=artwork.id,
                artwork_code=artwork.artwork_code,
                title=artwork.title,
                product_code=product.product_code,
                product_name=product.product_name,
                variant=product.variant,
                latest_version_id=latest.id,
                latest_version_number=latest.version_number,
                latest_file_url=latest.file_url,
                latest_workflow_status=latest.workflow_status,
                latest_check_status=latest.check_status,
                current_step_index=latest.current_step_index,
                waiting_on_role=required_role,
                waiting_seconds=_compute_waiting_seconds(latest, now),
                ready_to_print_version_number=(
                    ready_version.version_number if ready_version is not None else None
                ),
                findings_count=findings_counts.get(latest.id, 0),
                total_versions=len(art_versions),
                can_current_user_act=can_act,
                created_at=artwork.created_at,
                latest_uploaded_at=latest.created_at,
            )
        )

    return summaries


def get_artwork_detail(
    db: Session,
    *,
    artwork_code: str,
    current_user: User,
) -> ArtworkDetailResponse:
    """Return full artwork history, product master, decisions, step timings, and check findings."""
    cleaned_code = artwork_code.strip()
    row = db.execute(
        select(Artwork, Product)
        .join(Product, Artwork.product_id == Product.id)
        .where(Artwork.artwork_code == cleaned_code)
    ).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artwork '{cleaned_code}' not found.",
        )
    artwork, product = row

    versions = db.execute(
        select(ArtworkVersion)
        .where(ArtworkVersion.artwork_id == artwork.id)
        .order_by(ArtworkVersion.version_number.desc())
    ).scalars().all()
    version_ids = [v.id for v in versions]

    decisions_by_version: dict[UUID, list[ApprovalDecision]] = defaultdict(list)
    if version_ids:
        decisions = db.execute(
            select(ApprovalDecision)
            .where(ApprovalDecision.version_id.in_(version_ids))
            .order_by(ApprovalDecision.step_order.asc(), ApprovalDecision.decided_at.asc())
        ).scalars().all()
        for decision in decisions:
            decisions_by_version[decision.version_id].append(decision)

    runs_by_version: dict[UUID, list[CheckRun]] = defaultdict(list)
    findings_by_run: dict[UUID, list[CheckFinding]] = defaultdict(list)
    if version_ids:
        runs = db.execute(
            select(CheckRun)
            .where(CheckRun.version_id.in_(version_ids))
            .order_by(CheckRun.created_at.desc())
        ).scalars().all()
        run_ids = [r.id for r in runs]
        for run in runs:
            runs_by_version[run.version_id].append(run)
        if run_ids:
            findings = db.execute(
                select(CheckFinding).where(CheckFinding.check_run_id.in_(run_ids))
            ).scalars().all()
            for finding in findings:
                findings_by_run[finding.check_run_id].append(finding)

    user_ids: set[UUID] = {artwork.created_by}
    for version in versions:
        user_ids.add(version.uploaded_by)
    for dec_list in decisions_by_version.values():
        for dec in dec_list:
            user_ids.add(dec.reviewer_id)

    users = db.execute(select(User).where(User.id.in_(user_ids))).scalars().all()
    user_names = {u.id: u.full_name for u in users}

    now = datetime.now(timezone.utc)
    ready_version = next(
        (v for v in versions if v.workflow_status == WorkflowStatus.READY_TO_PRINT),
        None,
    )

    version_responses: list[ArtworkVersionDetailResponse] = []
    for version in versions:
        required_role = (
            get_required_role(version.current_step_index)
            if version.workflow_status == WorkflowStatus.IN_REVIEW
            else None
        )
        ver_decisions = decisions_by_version.get(version.id, [])

        if version.workflow_status == WorkflowStatus.IN_REVIEW or not ver_decisions:
            turnaround_end = now
        else:
            turnaround_end = max(d.decided_at for d in ver_decisions)
        total_turnaround_seconds = max(0, int((turnaround_end - version.created_at).total_seconds()))

        if version.workflow_status != WorkflowStatus.IN_REVIEW or required_role is None:
            can_approve = False
            can_reject = False
            block_reason = f"This version is {get_workflow_status_label(version.workflow_status)}."
        elif current_user.role != required_role:
            can_approve = False
            can_reject = False
            block_reason = (
                f"Waiting on {get_role_label(required_role)} for Step {version.current_step_index}. "
                f"Your current role ({get_role_label(current_user.role)}) has read-only access for this step."
            )
        elif version.uploaded_by == current_user.id:
            can_approve = False
            can_reject = True
            block_reason = (
                f"You uploaded this version and cannot approve it yourself. "
                f"Another {get_role_label(required_role)} must approve this step, or you may reject it with comments."
            )
        else:
            can_approve = True
            can_reject = True
            block_reason = None

        decision_responses = [
            ApprovalDecisionResponse(
                id=d.id,
                version_id=d.version_id,
                step_order=d.step_order,
                role=d.role,
                reviewer_id=d.reviewer_id,
                reviewer_name=user_names.get(d.reviewer_id, "Unknown User"),
                decision=d.decision,
                comment=d.comment,
                step_started_at=d.step_started_at,
                decided_at=d.decided_at,
                duration_seconds=d.duration_seconds,
            )
            for d in ver_decisions
        ]

        run_responses = [
            CheckRunDetailResponse(
                id=r.id,
                version_id=r.version_id,
                status=r.status,
                provider_used=r.provider_used,
                cost_usd_estimate=r.cost_usd_estimate,
                duration_ms=r.duration_ms,
                error_message=r.error_message,
                created_at=r.created_at,
                findings=[
                    CheckFindingResponse.model_validate(f)
                    for f in findings_by_run.get(r.id, [])
                ],
            )
            for r in runs_by_version.get(version.id, [])
        ]

        version_responses.append(
            ArtworkVersionDetailResponse(
                id=version.id,
                artwork_id=version.artwork_id,
                version_number=version.version_number,
                file_url=version.file_url,
                storage_key=version.storage_key,
                file_sha256=version.file_sha256,
                uploaded_by=version.uploaded_by,
                uploaded_by_name=user_names.get(version.uploaded_by, "Unknown User"),
                workflow_status=version.workflow_status,
                current_step_index=version.current_step_index,
                waiting_on_role=required_role,
                current_step_started_at=version.current_step_started_at,
                waiting_seconds=_compute_waiting_seconds(version, now),
                total_turnaround_seconds=total_turnaround_seconds,
                check_status=version.check_status,
                created_at=version.created_at,
                can_current_user_approve=can_approve,
                can_current_user_reject=can_reject,
                block_reason=block_reason,
                approval_decisions=decision_responses,
                check_runs=run_responses,
            )
        )

    return ArtworkDetailResponse(
        id=artwork.id,
        artwork_code=artwork.artwork_code,
        title=artwork.title,
        created_by=artwork.created_by,
        created_by_name=user_names.get(artwork.created_by, "Unknown User"),
        created_at=artwork.created_at,
        ready_to_print_version_number=(
            ready_version.version_number if ready_version is not None else None
        ),
        product=ProductResponse.model_validate(product),
        versions=version_responses,
    )


def build_version_csv_rows(
    db: Session,
    *,
    version_id: UUID,
    artwork_code: str,
    check_status: CheckStatus,
) -> list[tuple[str, str, str]]:
    """Build fail-closed (artwork, error_type, detail) CSV rows for a specific version."""
    if check_status == CheckStatus.FAILED:
        error_message = _latest_failed_run_errors_by_version(db, [version_id]).get(version_id)
        return _format_version_csv_rows(
            artwork_code=artwork_code,
            check_status=check_status,
            completed_run_id=None,
            findings=[],
            failed_error_message=error_message,
        )
    if check_status == CheckStatus.PENDING:
        return _format_version_csv_rows(
            artwork_code=artwork_code,
            check_status=check_status,
            completed_run_id=None,
            findings=[],
        )

    latest_run_id = _latest_completed_run_ids_by_version(db, [version_id]).get(version_id)
    findings = (
        db.execute(select(CheckFinding).where(CheckFinding.check_run_id == latest_run_id))
        .scalars()
        .all()
        if latest_run_id is not None
        else []
    )
    return _format_version_csv_rows(
        artwork_code=artwork_code,
        check_status=check_status,
        completed_run_id=latest_run_id,
        findings=list(findings),
    )


def rows_to_csv_string(rows: list[tuple[str, str, str]]) -> str:
    """Serialize rows with the required artwork,error_type,detail header."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(CSV_HEADERS)
    for row in rows:
        writer.writerow(row)
    return buffer.getvalue()


def export_version_report_csv(db: Session, *, version_id: UUID) -> tuple[str, str]:
    """Return (filename, csv_content) for a specific artwork version."""
    row = db.execute(
        select(ArtworkVersion, Artwork)
        .join(Artwork, ArtworkVersion.artwork_id == Artwork.id)
        .where(ArtworkVersion.id == version_id)
    ).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artwork version '{version_id}' not found.",
        )
    version, artwork = row
    csv_rows = build_version_csv_rows(
        db,
        version_id=version.id,
        artwork_code=artwork.artwork_code,
        check_status=version.check_status,
    )
    filename = f"{artwork.artwork_code}_v{version.version_number}_report.csv"
    return filename, rows_to_csv_string(csv_rows)


def export_all_artworks_csv(db: Session) -> str:
    """Export fail-closed check results CSV across all artworks (READY_TO_PRINT else latest)."""
    artworks = db.execute(select(Artwork).order_by(Artwork.artwork_code.asc())).scalars().all()
    if not artworks:
        return rows_to_csv_string([])

    artwork_ids = [a.id for a in artworks]
    versions = db.execute(
        select(ArtworkVersion)
        .where(ArtworkVersion.artwork_id.in_(artwork_ids))
        .order_by(ArtworkVersion.artwork_id.asc(), ArtworkVersion.version_number.desc())
    ).scalars().all()

    versions_by_artwork: dict[UUID, list[ArtworkVersion]] = defaultdict(list)
    for version in versions:
        versions_by_artwork[version.artwork_id].append(version)

    selected_items: list[tuple[Artwork, ArtworkVersion]] = []
    for artwork in artworks:
        art_versions = versions_by_artwork.get(artwork.id, [])
        if not art_versions:
            continue
        selected = next(
            (v for v in art_versions if v.workflow_status == WorkflowStatus.READY_TO_PRINT),
            art_versions[0],
        )
        selected_items.append((artwork, selected))

    if not selected_items:
        return rows_to_csv_string([])

    checked_version_ids = [
        v.id
        for _, v in selected_items
        if v.check_status in {CheckStatus.PASS, CheckStatus.ISSUES_FOUND}
    ]
    failed_version_ids = [
        v.id for _, v in selected_items if v.check_status == CheckStatus.FAILED
    ]

    latest_run_by_version = _latest_completed_run_ids_by_version(db, checked_version_ids)
    failed_errors_by_version = _latest_failed_run_errors_by_version(db, failed_version_ids)

    findings_by_run: dict[UUID, list[CheckFinding]] = defaultdict(list)
    if latest_run_by_version:
        findings = db.execute(
            select(CheckFinding).where(
                CheckFinding.check_run_id.in_(list(latest_run_by_version.values()))
            )
        ).scalars().all()
        for finding in findings:
            findings_by_run[finding.check_run_id].append(finding)

    all_rows: list[tuple[str, str, str]] = []
    for artwork, selected in selected_items:
        run_id = latest_run_by_version.get(selected.id)
        run_findings = findings_by_run.get(run_id, []) if run_id is not None else []
        all_rows.extend(
            _format_version_csv_rows(
                artwork_code=artwork.artwork_code,
                check_status=selected.check_status,
                completed_run_id=run_id,
                findings=run_findings,
                failed_error_message=failed_errors_by_version.get(selected.id),
            )
        )
    return rows_to_csv_string(all_rows)
