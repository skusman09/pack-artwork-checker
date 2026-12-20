import uuid
from collections.abc import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.models import User, UserRole
from app.core.database import get_db
from app.core.security import decode_access_token
from app.workflow.constants import format_role_list, get_role_label

_bearer_scheme = HTTPBearer(auto_error=False)

# Single source of truth for backend RBAC role groups.
INTERNAL_ROLES: tuple[UserRole, ...] = (
    UserRole.DESIGN_LEAD,
    UserRole.BRAND_MANAGER,
    UserRole.REGULATORY,
    UserRole.QUALITY,
)
UPLOAD_ARTWORK_ROLES: tuple[UserRole, ...] = (UserRole.DESIGN_LEAD,)
RECHECK_ARTWORK_ROLES: tuple[UserRole, ...] = INTERNAL_ROLES
EXPORT_CONSOLIDATED_CSV_ROLES: tuple[UserRole, ...] = INTERNAL_ROLES
AUDIT_VIEW_ROLES: tuple[UserRole, ...] = (
    UserRole.REGULATORY,
    UserRole.QUALITY,
)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate Bearer JWT and load the corresponding active User."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise _unauthorized("Missing authentication token.")

    try:
        payload = decode_access_token(credentials.credentials)
    except (jwt.PyJWTError, ValueError):
        raise _unauthorized("Invalid or expired authentication token.")

    subject = payload.get("sub")
    if not subject:
        raise _unauthorized("Authentication token missing subject.")

    try:
        user_id = uuid.UUID(str(subject))
    except ValueError:
        raise _unauthorized("Authentication token contains invalid subject.")

    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise _unauthorized("User account not found or inactive.")
    return user


def require_roles(*roles: UserRole) -> Callable[[User], User]:
    """Reusable FastAPI RBAC dependency enforcing that current_user holds one of the roles."""
    allowed = frozenset(roles)

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed:
            allowed_names = format_role_list(allowed)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Your role ({get_role_label(current_user.role)}) does not have permission "
                    f"to perform this action. Allowed roles: {allowed_names}."
                ),
            )
        return current_user

    return _dependency
