import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    SmallInteger,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import UserRole
from app.core.models_base import Base


class ApprovalDecisionType(str, Enum):
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class ApprovalDecision(Base):
    __tablename__ = "approval_decisions"
    __table_args__ = (
        CheckConstraint(
            "step_order >= 1 AND step_order <= 5",
            name="ck_approval_step_range",
        ),
        CheckConstraint(
            "duration_seconds >= 0",
            name="ck_approval_duration_non_negative",
        ),
        CheckConstraint(
            "decision != 'REJECTED' OR length(trim(coalesce(comment, ''))) > 0",
            name="ck_rejection_requires_comment",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("artwork_versions.id"), nullable=False, index=True
    )
    step_order: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(UserRole, name="user_role", create_type=False), nullable=False
    )
    reviewer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    decision: Mapped[ApprovalDecisionType] = mapped_column(
        SAEnum(ApprovalDecisionType, name="approval_decision_type"), nullable=False
    )
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    step_started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    decided_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
