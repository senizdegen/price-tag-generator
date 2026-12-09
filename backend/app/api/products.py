from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, Session
from app.models import Product
from app.schemas import ProductOut

router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("")
async def list_products(session: Session, _: CurrentUser) -> list[ProductOut]:
    rows = (await session.scalars(select(Product).order_by(Product.name))).all()
    return [ProductOut.model_validate(p.to_render_dict()) for p in rows]


@router.get("/{product_id}")
async def get_product(product_id: str, session: Session, _: CurrentUser) -> ProductOut:
    product = await session.get(Product, product_id)
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Product '{product_id}' not found")
    return ProductOut.model_validate(product.to_render_dict())
