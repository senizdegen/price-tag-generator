"""Single-container deploys (Render): the API also serves the built frontend."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.spa import mount_spa


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>app</html>")
    (tmp_path / "assets" / "app-123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    return tmp_path


@pytest.fixture
async def client(dist: Path) -> AsyncClient:
    app = FastAPI()

    @app.get("/api/ping")
    async def ping() -> dict[str, str]:
        return {"pong": "yes"}

    mount_spa(app, dist)
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def test_index_and_client_routes_get_the_app(client: AsyncClient) -> None:
    for path in ("/", "/templates", "/templates/abc/edit"):
        response = await client.get(path)
        assert response.status_code == 200
        assert response.text == "<html>app</html>"
        assert response.headers["cache-control"] == "no-cache"


async def test_static_files_are_served(client: AsyncClient) -> None:
    asset = await client.get("/assets/app-123.js")
    assert asset.text == "console.log(1)"
    assert "immutable" in asset.headers["cache-control"]
    assert (await client.get("/favicon.svg")).text == "<svg/>"


async def test_api_routes_win_and_unknown_api_paths_stay_404(client: AsyncClient) -> None:
    assert (await client.get("/api/ping")).json() == {"pong": "yes"}
    missing = await client.get("/api/nope")
    assert missing.status_code == 404
    assert missing.headers["content-type"].startswith("application/json")


async def test_path_traversal_is_not_served(client: AsyncClient, dist: Path) -> None:
    (dist.parent / "secret.txt").write_text("secret")
    response = await client.get("/..%2Fsecret.txt")
    assert "secret" not in response.text
