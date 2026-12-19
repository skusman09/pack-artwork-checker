import uuid
from datetime import datetime
from decimal import Decimal
from enum import Enum
from typing import Any

from sqlalchemy import (
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models_base import Base


class CheckRunStatus(str, Enum):
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class FindingSeverity(str, Enum):
    ERROR = "ERROR"
    WARNING = "WARNING"


class PanelLocation(str, Enum):
    FRONT = "FRONT"
    BACK = "BACK"
    BOTH = "BOTH"
    UNKNOWN = "UNKNOWN"


class CheckRun(Base):
    __tablename__ = "check_runs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("artwork_versions.id"), nullable=False, index=True
    )
    status: Mapped[CheckRunStatus] = mapped_column(
        SAEnum(CheckRunStatus, name="check_run_status"), nullable=False
    )
    provider_used: Mapped[str | None] = mapped_column(String(64), nullable=True)
    raw_extraction_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB, nullable=True
    )
    ocr_metrics_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB, nullable=True
    )
    cost_usd_estimate: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 6), nullable=True
    )
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CheckFinding(Base):
    __tablename__ = "check_findings"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    check_run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("check_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    rule_id: Mapped[str] = mapped_column(String(16), nullable=False)
    error_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[FindingSeverity] = mapped_column(
        SAEnum(FindingSeverity, name="finding_severity"), nullable=False
    )
    panel: Mapped[PanelLocation] = mapped_column(
        SAEnum(PanelLocation, name="panel_location"),
        nullable=False,
        default=PanelLocation.UNKNOWN,
        server_default=text("'UNKNOWN'"),
    )
    location_hint: Mapped[str] = mapped_column(
        String(255), nullable=False, default="", server_default=text("''")
    )
    detail: Mapped[str] = mapped_column(Text, nullable=False)
