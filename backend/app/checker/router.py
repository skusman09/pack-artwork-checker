from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import RECHECK_ARTWORK_ROLES, require_roles
from app.auth.models import User
from app.checker.schemas import CheckRunOut
from app.checker.service import recheck_version_by_id
from app.core.database import get_db

router = APIRouter(prefix="/api/versions", tags=["checker"])


@router.post("/{version_id}/recheck", response_model=CheckRunOut)
def recheck_version_endpoint(
    version_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*RECHECK_ARTWORK_ROLES)),
) -> CheckRunOut:
    """Re-run the 4-stage hybrid compliance checker for an existing artwork version."""
    return recheck_version_by_id(db, version_id=version_id, actor=current_user)
