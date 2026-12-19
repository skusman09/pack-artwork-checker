from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.artworks.models import CheckStatus, WorkflowStatus
from app.auth.models import UserRole
from app.checker.models import CheckRunStatus, FindingSeverity, PanelLocation
from app.products.schemas import ProductResponse
from app.workflow.schemas import ApprovalDecisionResponse


class CheckFindingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    check_run_id: UUID
    rule_id: str
    error_type: str
    severity: FindingSeverity
    panel: PanelLocation
    location_hint: str
    detail: str


class CheckRunDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    version_id: UUID
    status: CheckRunStatus
    provider_used: str | None
    cost_usd_estimate: Decimal | None
    duration_ms: int | None
    error_message: str | None
    created_at: datetime
    findings: list[CheckFindingResponse]


class ArtworkVersionDetailResponse(BaseModel):
    id: UUID
    artwork_id: UUID
    version_number: int
    file_url: str
    storage_key: str
    file_sha256: str
    uploaded_by: UUID
    uploaded_by_name: str
    workflow_status: WorkflowStatus
    current_step_index: int | None
    waiting_on_role: UserRole | None
    current_step_started_at: datetime | None
    waiting_seconds: int | None
    total_turnaround_seconds: int
    check_status: CheckStatus
    created_at: datetime
    can_current_user_approve: bool
    can_current_user_reject: bool
    block_reason: str | None
    approval_decisions: list[ApprovalDecisionResponse]
    check_runs: list[CheckRunDetailResponse]


class ArtworkUploadResponse(BaseModel):
    artwork_id: UUID
    artwork_code: str
    product_code: str
    title: str
    version_id: UUID
    version_number: int
    file_url: str
    storage_key: str
    file_sha256: str
    workflow_status: WorkflowStatus
    current_step_index: int | None
    waiting_on_role: UserRole | None
    check_status: CheckStatus
    created_at: datetime


class ArtworkSummaryResponse(BaseModel):
    id: UUID
    artwork_code: str
    title: str
    product_code: str
    product_name: str
    variant: str
    latest_version_id: UUID
    latest_version_number: int
    latest_file_url: str
    latest_workflow_status: WorkflowStatus
    latest_check_status: CheckStatus
    current_step_index: int | None
    waiting_on_role: UserRole | None
    waiting_seconds: int | None
    ready_to_print_version_number: int | None
    findings_count: int
    total_versions: int
    can_current_user_act: bool
    created_at: datetime
    latest_uploaded_at: datetime


class ArtworkDetailResponse(BaseModel):
    id: UUID
    artwork_code: str
    title: str
    created_by: UUID
    created_by_name: str
    created_at: datetime
    ready_to_print_version_number: int | None
    product: ProductResponse
    versions: list[ArtworkVersionDetailResponse]
