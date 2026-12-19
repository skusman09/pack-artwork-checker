from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.auth.models import User
from app.core.database import get_db
from app.products.models import Product
from app.products.schemas import ProductResponse

router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("", response_model=list[ProductResponse])
def list_products(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[Product]:
    """List all master products ordered by product_code ascending."""
    stmt = select(Product).order_by(Product.product_code.asc())
    return list(db.execute(stmt).scalars().all())


@router.get("/{product_code}", response_model=ProductResponse)
def get_product(
    product_code: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Product:
    """Return a single master product by product_code (e.g., P1..P8)."""
    normalized_code = product_code.strip().upper()
    product = db.execute(
        select(Product).where(Product.product_code == normalized_code)
    ).scalar_one_or_none()
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{normalized_code}' not found.",
        )
    return product
