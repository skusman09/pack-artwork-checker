from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class ProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_code: str
    product_name: str
    variant: str
    net_quantity: str
    mrp_inr: Decimal
    ingredients_in_order: list[str]
    approved_claims: list[str]
    created_at: datetime
