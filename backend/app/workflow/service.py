from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.artworks.models import Artwork, ArtworkVersion, WorkflowStatus
from app.audit.service import append_audit_event
from app.auth.models import User
from app.workflow.constants import APPROVAL_SEQUENCE, get_required_role, get_role_label
from app.workflow.models import ApprovalDecision, ApprovalDecisionType
from app.workflow.schemas import ApprovalDecisionResponse, WorkflowActionResponse


def _build_decision_response(decision: ApprovalDecision, reviewer_name: str) -> ApprovalDecisionResponse:
    return ApprovalDecisionResponse(
        id=decision.id,
        version_id=decision.version_id,
        step_order=decision.step_order,
        role=decision.role,
        reviewer_id=decision.reviewer_id,
        reviewer_name=reviewer_name,
        decision=decision.decision,
        comment=decision.comment,
        step_started_at=decision.step_started_at,
        decided_at=decision.decided_at,
        duration_seconds=decision.duration_seconds,
    )


def _lock_version_or_404(db: Session, version_id: UUID) -> ArtworkVersion:
    version = db.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == version_id).with_for_update()
    ).scalar_one_or_none()
    if version is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artwork version '{version_id}' not found.",
        )
    return version


def _ensure_in_review(version: ArtworkVersion) -> int:
    if version.workflow_status != WorkflowStatus.IN_REVIEW or version.current_step_index is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Version is in status '{version.workflow_status.value}' and cannot be acted upon.",
        )
    return version.current_step_index


def _ensure_matching_role(step_index: int, actor: User) -> None:
    required_role = get_required_role(step_index)
    if required_role is None or actor.role != required_role:
        expected = get_role_label(required_role)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"This version is awaiting approval from {expected} (Step {step_index}), "
                f"not {get_role_label(actor.role)}."
            ),
        )


def approve_version(
    db: Session,
    *,
    version_id: UUID,
    actor: User,
    comment: str | None = None,
) -> WorkflowActionResponse:
    """Approve the current workflow step; Step 5 atomically promotes and supersedes prior finals."""
    version = _lock_version_or_404(db, version_id)
    step_order = _ensure_in_review(version)
    _ensure_matching_role(step_order, actor)

    if actor.id == version.uploaded_by:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "The uploader cannot approve their own artwork version. "
                "Another reviewer with this role must approve this step."
            ),
        )

    now = datetime.now(timezone.utc)
    step_started_at = version.current_step_started_at or version.created_at
    duration_seconds = max(0, int((now - step_started_at).total_seconds()))
    trimmed_comment = comment.strip() if comment and comment.strip() else None

    decision = ApprovalDecision(
        version_id=version.id,
        step_order=step_order,
        role=actor.role,
        reviewer_id=actor.id,
        decision=ApprovalDecisionType.APPROVED,
        comment=trimmed_comment,
        step_started_at=step_started_at,
        decided_at=now,
        duration_seconds=duration_seconds,
    )
    db.add(decision)

    superseded_ids: list[UUID] = []

    if step_order < len(APPROVAL_SEQUENCE):
        artwork = db.execute(select(Artwork).where(Artwork.id == version.artwork_id)).scalar_one()
        next_step = step_order + 1
        next_role = get_required_role(next_step)
        version.current_step_index = next_step
        version.current_step_started_at = now
        db.flush()

        append_audit_event(
            db,
            event_type="STEP_APPROVED",
            entity_type="artwork_version",
            entity_id=version.id,
            actor_id=actor.id,
            actor_role=actor.role,
            payload={
                "artwork_code": artwork.artwork_code,
                "version_number": version.version_number,
                "step_order": step_order,
                "next_step_index": next_step,
                "next_role": next_role.value if next_role else None,
                "duration_seconds": duration_seconds,
                "comment": trimmed_comment,
            },
        )
    else:
        # Final step (PRINT_VENDOR): lock parent artwork row to serialize READY_TO_PRINT promotion.
        artwork = db.execute(
            select(Artwork).where(Artwork.id == version.artwork_id).with_for_update()
        ).scalar_one()

        existing_ready_versions = db.execute(
            select(ArtworkVersion)
            .where(
                ArtworkVersion.artwork_id == artwork.id,
                ArtworkVersion.workflow_status == WorkflowStatus.READY_TO_PRINT,
                ArtworkVersion.id != version.id,
            )
            .with_for_update()
        ).scalars().all()

        for old_version in existing_ready_versions:
            old_version.workflow_status = WorkflowStatus.SUPERSEDED
            old_version.current_step_index = None
            old_version.current_step_started_at = None
            superseded_ids.append(old_version.id)

        # Flush SUPERSEDED before setting READY_TO_PRINT so partial unique index never trips transiently.
        if existing_ready_versions:
            db.flush()
            for old_version in existing_ready_versions:
                append_audit_event(
                    db,
                    event_type="VERSION_SUPERSEDED",
                    entity_type="artwork_version",
                    entity_id=old_version.id,
                    actor_id=actor.id,
                    actor_role=actor.role,
                    payload={
                        "artwork_code": artwork.artwork_code,
                        "superseded_version_number": old_version.version_number,
                        "replaced_by_version_id": str(version.id),
                        "replaced_by_version_number": version.version_number,
                    },
                )

        version.workflow_status = WorkflowStatus.READY_TO_PRINT
        version.current_step_index = None
        version.current_step_started_at = None
        db.flush()

        append_audit_event(
            db,
            event_type="VERSION_READY_TO_PRINT",
            entity_type="artwork_version",
            entity_id=version.id,
            actor_id=actor.id,
            actor_role=actor.role,
            payload={
                "artwork_code": artwork.artwork_code,
                "version_number": version.version_number,
                "step_order": step_order,
                "duration_seconds": duration_seconds,
                "comment": trimmed_comment,
                "superseded_version_ids": [str(vid) for vid in superseded_ids],
            },
        )

    db.commit()
    db.refresh(version)
    db.refresh(decision)

    return WorkflowActionResponse(
        version_id=version.id,
        artwork_id=artwork.id,
        artwork_code=artwork.artwork_code,
        version_number=version.version_number,
        workflow_status=version.workflow_status,
        current_step_index=version.current_step_index,
        waiting_on_role=get_required_role(version.current_step_index),
        current_step_started_at=version.current_step_started_at,
        superseded_version_ids=superseded_ids,
        decision=_build_decision_response(decision, actor.full_name),
    )


def reject_version(
    db: Session,
    *,
    version_id: UUID,
    actor: User,
    comment: str,
) -> WorkflowActionResponse:
    """Reject the active step with a required non-empty comment and request changes."""
    trimmed_comment = comment.strip() if comment else ""
    if not trimmed_comment:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Rejection comment is required and cannot be blank.",
        )

    version = _lock_version_or_404(db, version_id)
    step_order = _ensure_in_review(version)
    _ensure_matching_role(step_order, actor)

    artwork = db.execute(select(Artwork).where(Artwork.id == version.artwork_id)).scalar_one()

    now = datetime.now(timezone.utc)
    step_started_at = version.current_step_started_at or version.created_at
    duration_seconds = max(0, int((now - step_started_at).total_seconds()))

    decision = ApprovalDecision(
        version_id=version.id,
        step_order=step_order,
        role=actor.role,
        reviewer_id=actor.id,
        decision=ApprovalDecisionType.REJECTED,
        comment=trimmed_comment,
        step_started_at=step_started_at,
        decided_at=now,
        duration_seconds=duration_seconds,
    )
    db.add(decision)

    version.workflow_status = WorkflowStatus.CHANGES_REQUESTED
    version.current_step_index = None
    version.current_step_started_at = None
    db.flush()

    append_audit_event(
        db,
        event_type="VERSION_REJECTED",
        entity_type="artwork_version",
        entity_id=version.id,
        actor_id=actor.id,
        actor_role=actor.role,
        payload={
            "artwork_code": artwork.artwork_code,
            "version_number": version.version_number,
            "step_order": step_order,
            "duration_seconds": duration_seconds,
            "comment": trimmed_comment,
        },
    )

    db.commit()
    db.refresh(version)
    db.refresh(decision)

    return WorkflowActionResponse(
        version_id=version.id,
        artwork_id=artwork.id,
        artwork_code=artwork.artwork_code,
        version_number=version.version_number,
        workflow_status=version.workflow_status,
        current_step_index=version.current_step_index,
        waiting_on_role=None,
        current_step_started_at=version.current_step_started_at,
        superseded_version_ids=[],
        decision=_build_decision_response(decision, actor.full_name),
    )
