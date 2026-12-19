from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.auth.models import User
from app.core.database import get_db
from app.workflow.schemas import ApproveRequest, RejectRequest, WorkflowActionResponse
from app.workflow.service import approve_version, reject_version

router = APIRouter(prefix="/api/versions", tags=["workflow"])


@router.post("/{version_id}/approve", response_model=WorkflowActionResponse)
def approve_artwork_version(
    version_id: UUID,
    payload: ApproveRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WorkflowActionResponse:
    """Approve the current workflow step for an artwork version."""
    comment = payload.comment if payload is not None else None
    return approve_version(db, version_id=version_id, actor=current_user, comment=comment)


@router.post("/{version_id}/reject", response_model=WorkflowActionResponse)
def reject_artwork_version(
    version_id: UUID,
    payload: RejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WorkflowActionResponse:
    """Reject the current workflow step with a mandatory non-empty comment."""
    return reject_version(db, version_id=version_id, actor=current_user, comment=payload.comment)
