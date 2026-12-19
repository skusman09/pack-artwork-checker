from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator

from app.artworks.models import WorkflowStatus
from app.auth.models import UserRole
from app.workflow.models import ApprovalDecisionType


class ApproveRequest(BaseModel):
    comment: str | None = None


class RejectRequest(BaseModel):
    comment: str

    @field_validator("comment")
    @classmethod
    def require_non_empty_comment(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Rejection comment is required and cannot be blank.")
        return trimmed


class ApprovalDecisionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    version_id: UUID
    step_order: int
    role: UserRole
    reviewer_id: UUID
    reviewer_name: str
    decision: ApprovalDecisionType
    comment: str | None
    step_started_at: datetime
    decided_at: datetime
    duration_seconds: int


class WorkflowActionResponse(BaseModel):
    version_id: UUID
    artwork_id: UUID
    artwork_code: str
    version_number: int
    workflow_status: WorkflowStatus
    current_step_index: int | None
    waiting_on_role: UserRole | None
    current_step_started_at: datetime | None
    superseded_version_ids: list[UUID]
    decision: ApprovalDecisionResponse
