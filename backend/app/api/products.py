from fastapi import APIRouter

from app.deps import CurrentUser, Repos
from app.errors import NotFoundError
from app.schemas import ProductOut

router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("")
async def list_products(repos: Repos, _: CurrentUser) -> list[ProductOut]:
    return [ProductOut.model_validate(p) for p in await repos.products.all()]


@router.get("/{product_id}")
async def get_product(product_id: str, repos: Repos, _: CurrentUser) -> ProductOut:
    product = await repos.products.get(product_id)
    if product is None:
        raise NotFoundError(f"Product '{product_id}' not found")
    return ProductOut.model_validate(product)
