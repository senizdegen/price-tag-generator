import pymupdf
import pytest
from httpx import AsyncClient

from tests.conftest import template_id

pytestmark = pytest.mark.db

SAMSUNG = "samsung-galaxy-s25-fe-128-white"


async def test_render_pdf(viewer_client: AsyncClient) -> None:
    tid = await template_id(viewer_client, "Рассрочка")
    body = {"template_id": tid, "items": [{"product_id": SAMSUNG, "copies": 9}]}
    response = await viewer_client.post("/api/render/pdf", json=body)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    with pymupdf.open(stream=response.content, filetype="pdf") as doc:
        assert doc.page_count == 2  # 85.2×67.8 mm → 2 cols × 4 rows = 8 per sheet
    assert response.headers["x-page-count"] == "2"


@pytest.mark.parametrize(
    "items",
    [[{"product_id": SAMSUNG, "copies": 0}], []],
    ids=["zero-copies", "no-items"],
)
async def test_render_pdf_validation(viewer_client: AsyncClient, items: list[object]) -> None:
    tid = await template_id(viewer_client, "Мини")
    response = await viewer_client.post("/api/render/pdf", json={"template_id": tid, "items": items})
    assert response.status_code == 422


async def test_render_unknown_product(viewer_client: AsyncClient) -> None:
    tid = await template_id(viewer_client, "Мини")
    body = {"template_id": tid, "items": [{"product_id": "ghost", "copies": 1}]}
    response = await viewer_client.post("/api/render/pdf", json=body)
    assert response.status_code == 404
    assert "ghost" in response.text


async def test_render_tag_too_big_for_a4(editor_client: AsyncClient) -> None:
    huge = {"unit": "mm", "size": {"width": 250, "height": 100}, "elements": []}
    created = await editor_client.post("/api/templates", json={"name": "Huge", "definition": huge})
    body = {"template_id": created.json()["id"], "items": [{"product_id": SAMSUNG}]}
    response = await editor_client.post("/api/render/pdf", json=body)
    assert response.status_code == 422
    assert "A4" in response.text


async def test_preview_inline_draft(viewer_client: AsyncClient) -> None:
    draft = {"unit": "mm", "size": {"width": 30, "height": 20}, "elements": []}
    body = {"template": draft, "product_id": SAMSUNG}
    response = await viewer_client.post("/api/render/preview", json=body)
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content.startswith(b"\x89PNG")


async def test_preview_draft_with_error(viewer_client: AsyncClient) -> None:
    draft = {
        "unit": "mm",
        "size": {"width": 30, "height": 20},
        "elements": [{"id": "t", "type": "text", "x": 0, "y": 0, "width": 5, "height": 5, "text": "{prise}"}],
    }
    response = await viewer_client.post(
        "/api/render/preview", json={"template": draft, "product_id": SAMSUNG}
    )
    assert response.status_code == 422
    assert "prise" in response.text


async def test_preview_needs_exactly_one_source(viewer_client: AsyncClient) -> None:
    tid = await template_id(viewer_client, "Мини")
    body = {"template_id": tid, "template": {}, "product_id": SAMSUNG}
    assert (await viewer_client.post("/api/render/preview", json=body)).status_code == 422


async def test_page_preview(viewer_client: AsyncClient) -> None:
    tid = await template_id(viewer_client, "Промо")
    body = {"template_id": tid, "items": [{"product_id": SAMSUNG, "copies": 10}], "page_number": 2}
    response = await viewer_client.post("/api/render/page-preview", json=body)
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"\x89PNG")
    assert response.headers["x-page-count"] == "2"
