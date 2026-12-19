from app.auth.models import UserRole

APPROVAL_SEQUENCE: tuple[UserRole, ...] = (
    UserRole.DESIGN_LEAD,    # Step 1
    UserRole.BRAND_MANAGER,  # Step 2
    UserRole.REGULATORY,     # Step 3
    UserRole.QUALITY,        # Step 4
    UserRole.PRINT_VENDOR,   # Step 5
)


def get_required_role(step_index: int | None) -> UserRole | None:
    """Map a 1-based workflow step index (1..5) to its required UserRole."""
    if step_index is None or step_index < 1 or step_index > len(APPROVAL_SEQUENCE):
        return None
    return APPROVAL_SEQUENCE[step_index - 1]
