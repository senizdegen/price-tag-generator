import json
from typing import Any

import pytest
from httpx import AsyncClient

from app.config import get_settings
from app.rendering.dsl import TemplateDefinition
from tests.conftest import template_id

pytestmark = pytest.mark.db

SIMPLE = {
    "unit": "mm",
    "size": {"width": 50, "height": 30},
    "elements": [
        {"id": "t", "type": "text", "x": 1, "y": 1, "width": 48, "height": 8, "text": "{name}"},
        {"id": "q", "type": "qr", "x": 15, "y": 10, "size": 18},
    ],
}


def with_element(element: dict[str, Any]) -> dict[str, Any]:
    return SIMPLE | {"elements": [*SIMPLE["elements"], element]}


async def test_list_seeded_templates(viewer_client: AsyncClient) -> None:
    names = [t["name"] for t in (await viewer_client.get("/api/templates")).json()]
    assert len(names) == 3


async def test_template_crud(editor_client: AsyncClient) -> None:
    created = await editor_client.post("/api/templates", json={"name": "Test", "definition": SIMPLE})
    assert created.status_code == 201, created.text
    tid = created.json()["id"]

    fetched = await editor_client.get(f"/api/templates/{tid}")
    assert fetched.json()["definition"]["size"] == {"width": 50, "height": 30}

    updated = await editor_client.put(f"/api/templates/{tid}", json={"name": "Renamed", "definition": SIMPLE})
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed"

    assert (await editor_client.delete(f"/api/templates/{tid}")).status_code == 204
    assert (await editor_client.get(f"/api/templates/{tid}")).status_code == 404


async def test_viewer_cannot_write(viewer_client: AsyncClient) -> None:
    response = await viewer_client.post("/api/templates", json={"name": "X", "definition": SIMPLE})
    assert response.status_code == 403


async def test_template_with_unknown_placeholder(editor_client: AsyncClient) -> None:
    bad = with_element(
        {"id": "p", "type": "text", "x": 1, "y": 1, "width": 9, "height": 9, "text": "{prise}"}
    )
    response = await editor_client.post("/api/templates", json={"name": "Bad", "definition": bad})
    assert response.status_code == 422
    assert "prise" in response.text


async def test_template_with_unknown_asset(editor_client: AsyncClient) -> None:
    bad = with_element(
        {"id": "i", "type": "image", "x": 1, "y": 1, "width": 5, "height": 5, "asset_id": "nope"}
    )
    response = await editor_client.post("/api/templates", json={"name": "Bad", "definition": bad})
    assert response.status_code == 422
    assert "nope" in response.text


async def test_template_invalid_structure(editor_client: AsyncClient) -> None:
    bad = SIMPLE | {"size": {"width": -5, "height": 10}}
    response = await editor_client.post("/api/templates", json={"name": "Bad", "definition": bad})
    assert response.status_code == 422


async def test_template_duplicate_name(editor_client: AsyncClient) -> None:
    payload = {"name": "Twin", "definition": SIMPLE}
    assert (await editor_client.post("/api/templates", json=payload)).status_code == 201
    assert (await editor_client.post("/api/templates", json=payload)).status_code == 409


async def test_template_import_export(editor_client: AsyncClient) -> None:
    source = get_settings().seed_dir / "templates" / "mini-qr.json"
    data = json.loads(source.read_text(encoding="utf-8")) | {"name": "Imported"}
    files = {"file": ("t.json", json.dumps(data).encode(), "application/json")}
    imported = await editor_client.post("/api/templates/import", files=files)
    assert imported.status_code == 201, imported.text

    exported = await editor_client.get(f"/api/templates/{imported.json()['id']}/export")
    assert exported.status_code == 200
    assert "attachment" in exported.headers["content-disposition"]
    exported_data = exported.json()
    assert exported_data.pop("name") == data.pop("name")
    # Stored templates are normalised (defaults filled in) but mean the same thing.
    assert TemplateDefinition.model_validate(exported_data) == TemplateDefinition.model_validate(data)


async def test_import_rejects_garbage(editor_client: AsyncClient) -> None:
    files = {"file": ("t.json", b"not json", "application/json")}
    assert (await editor_client.post("/api/templates/import", files=files)).status_code == 422


async def test_export_seeded(viewer_client: AsyncClient) -> None:
    tid = await template_id(viewer_client, "Мини")
    exported = (await viewer_client.get(f"/api/templates/{tid}/export")).json()
    assert exported["name"].startswith("Мини") and exported["size"]["width"] == 25.4


async def test_import_rejects_too_long_name(editor_client: AsyncClient) -> None:
    body = json.dumps({"name": "x" * 201, "unit": "mm", "size": {"width": 10, "height": 10}, "elements": []})
    files = {"file": ("t.json", body.encode(), "application/json")}
    response = await editor_client.post("/api/templates/import", files=files)
    assert response.status_code == 422
    assert "longer than 200" in response.json()["detail"]
