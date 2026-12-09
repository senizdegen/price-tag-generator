import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.db


async def test_list_assets(viewer_client: AsyncClient) -> None:
    ids = {a["id"] for a in (await viewer_client.get("/api/assets")).json()}
    assert {"icon-phone", "icon-globe", "icon-tradein"} <= ids


async def test_asset_upload_and_download(editor_client: AsyncClient, png_asset: bytes) -> None:
    files = {"file": ("My Logo.png", png_asset, "image/png")}
    created = await editor_client.post("/api/assets", files=files)
    assert created.status_code == 201, created.text
    asset_id = created.json()["id"]
    assert asset_id.startswith("my-logo")

    downloaded = await editor_client.get(f"/api/assets/{asset_id}")
    assert downloaded.status_code == 200
    assert downloaded.headers["content-type"] == "image/png"
    assert downloaded.content == png_asset


async def test_asset_rejects_non_image(editor_client: AsyncClient) -> None:
    files = {"file": ("evil.png", b"<script>", "image/png")}
    assert (await editor_client.post("/api/assets", files=files)).status_code == 415


async def test_viewer_cannot_upload(viewer_client: AsyncClient, png_asset: bytes) -> None:
    files = {"file": ("a.png", png_asset, "image/png")}
    assert (await viewer_client.post("/api/assets", files=files)).status_code == 403
