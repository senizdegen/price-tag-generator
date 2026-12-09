import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.db


async def test_list_products(viewer_client: AsyncClient) -> None:
    response = await viewer_client.get("/api/products")
    assert response.status_code == 200
    products = response.json()
    assert len(products) == 3
    assert {p["id"] for p in products} == {
        "samsung-galaxy-s25-fe-128-white",
        "apple-iphone-18-pro-max-256-burgundy",
        "apple-airpods-5-white",
    }
    assert all(set(p["installment"]) == {"monthly_payment", "months"} for p in products)


async def test_get_product(viewer_client: AsyncClient) -> None:
    response = await viewer_client.get("/api/products/apple-airpods-5-white")
    assert response.status_code == 200
    assert response.json()["price_with_tariff"] == 96012
    assert (await viewer_client.get("/api/products/nope")).status_code == 404


async def test_products_require_login(client: AsyncClient) -> None:
    assert (await client.get("/api/products")).status_code == 401
