from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit.models import AuditLog
from app.audit.schemas import AuditLogResponse, AuditVerifyResponse
from app.audit.service import verify_audit_chain
from app.auth.deps import AUDIT_VIEW_ROLES, require_roles
from app.auth.models import User
from app.core.database import get_db

# Append-only audit router: intentionally exposes NO PUT, PATCH, or DELETE routes.
router = APIRouter(prefix="/api/audit", tags=["audit"])


@router.get("/verify", response_model=AuditVerifyResponse)
def verify_audit_ledger(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(*AUDIT_VIEW_ROLES)),
) -> AuditVerifyResponse:
    """Recompute the full SHA-256 hash chain across all audit log entries."""
    return verify_audit_chain(db)


@router.get("", response_model=list[AuditLogResponse])
def list_audit_logs(
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    order: Literal["desc", "asc"] = Query(default="desc"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(*AUDIT_VIEW_ROLES)),
) -> list[AuditLog]:
    """List append-only audit log entries with optional entity filters."""
    stmt = select(AuditLog)
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type.strip())
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id.strip())
    stmt = stmt.order_by(AuditLog.id.asc() if order == "asc" else AuditLog.id.desc())
    stmt = stmt.limit(limit)
    return list(db.execute(stmt).scalars().all())
