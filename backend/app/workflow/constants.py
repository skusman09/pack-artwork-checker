from collections.abc import Iterable

from app.artworks.models import WorkflowStatus
from app.auth.models import UserRole

APPROVAL_SEQUENCE: tuple[UserRole, ...] = (
    UserRole.DESIGN_LEAD,    # Step 1
    UserRole.BRAND_MANAGER,  # Step 2
    UserRole.REGULATORY,     # Step 3
    UserRole.QUALITY,        # Step 4
    UserRole.PRINT_VENDOR,   # Step 5
)

ROLE_LABELS: dict[UserRole, str] = {
    UserRole.DESIGN_LEAD: "Design Lead",
    UserRole.BRAND_MANAGER: "Brand Manager",
    UserRole.REGULATORY: "Regulatory",
    UserRole.QUALITY: "Quality",
    UserRole.PRINT_VENDOR: "Print Vendor",
}

WORKFLOW_STATUS_LABELS: dict[WorkflowStatus, str] = {
    WorkflowStatus.IN_REVIEW: "In Review",
    WorkflowStatus.CHANGES_REQUESTED: "Changes Requested",
    WorkflowStatus.READY_TO_PRINT: "Ready to Print",
    WorkflowStatus.SUPERSEDED: "Superseded",
}

_ROLE_ORDER: dict[UserRole, int] = {role: idx for idx, role in enumerate(APPROVAL_SEQUENCE)}


def get_required_role(step_index: int | None) -> UserRole | None:
    """Map a 1-based workflow step index (1..5) to its required UserRole."""
    if step_index is None or step_index < 1 or step_index > len(APPROVAL_SEQUENCE):
        return None
    return APPROVAL_SEQUENCE[step_index - 1]


def get_role_label(role: UserRole | None) -> str:
    """Return human-readable label for a UserRole."""
    if role is None:
        return "Unassigned"
    return ROLE_LABELS.get(role, role.value)


def format_role_list(roles: Iterable[UserRole]) -> str:
    """Format roles in canonical workflow order using human-readable labels."""
    ordered = sorted(set(roles), key=lambda r: _ROLE_ORDER.get(r, len(APPROVAL_SEQUENCE)))
    return ", ".join(get_role_label(role) for role in ordered)


def get_workflow_status_label(workflow_status: WorkflowStatus) -> str:
    """Return human-readable label for a WorkflowStatus."""
    return WORKFLOW_STATUS_LABELS.get(workflow_status, workflow_status.value)
