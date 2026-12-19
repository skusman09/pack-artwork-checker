import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models_base import Base


class WorkflowStatus(str, Enum):
    IN_REVIEW = "IN_REVIEW"
    CHANGES_REQUESTED = "CHANGES_REQUESTED"
    READY_TO_PRINT = "READY_TO_PRINT"
    SUPERSEDED = "SUPERSEDED"


class CheckStatus(str, Enum):
    PENDING = "PENDING"
    PASS = "PASS"
    ISSUES_FOUND = "ISSUES_FOUND"
    FAILED = "FAILED"


class Artwork(Base):
    __tablename__ = "artworks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    artwork_code: Mapped[str] = mapped_column(
        String(64), unique=True, index=True, nullable=False
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    created_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ArtworkVersion(Base):
    __tablename__ = "artwork_versions"
    __table_args__ = (
        UniqueConstraint("artwork_id", "version_number", name="uq_artwork_version_number"),
        CheckConstraint("version_number >= 1", name="ck_version_number_positive"),
        CheckConstraint(
            "current_step_index IS NULL OR (current_step_index >= 1 AND current_step_index <= 5)",
            name="ck_version_step_range",
        ),
        Index(
            "uq_one_ready_to_print_per_artwork",
            "artwork_id",
            unique=True,
            postgresql_where=text("workflow_status = 'READY_TO_PRINT'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    artwork_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("artworks.id"), nullable=False, index=True
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    file_url: Mapped[str] = mapped_column(Text, nullable=False)
    storage_key: Mapped[str] = mapped_column(Text, nullable=False)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    workflow_status: Mapped[WorkflowStatus] = mapped_column(
        SAEnum(WorkflowStatus, name="workflow_status"),
        nullable=False,
        default=WorkflowStatus.IN_REVIEW,
        server_default=text("'IN_REVIEW'"),
    )
    current_step_index: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    current_step_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    check_status: Mapped[CheckStatus] = mapped_column(
        SAEnum(CheckStatus, name="check_status"),
        nullable=False,
        default=CheckStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
