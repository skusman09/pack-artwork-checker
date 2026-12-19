import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, Numeric, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models_base import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    product_code: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    variant: Mapped[str] = mapped_column(String(255), nullable=False)
    net_quantity: Mapped[str] = mapped_column(String(64), nullable=False)
    mrp_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    ingredients_in_order: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    approved_claims: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
