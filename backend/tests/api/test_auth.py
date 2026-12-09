import pytest
from httpx import AsyncClient

from app.config import get_settings

pytestmark = pytest.mark.db


async def test_login_ok(client: AsyncClient) -> None:
    s = get_settings()
    response = await client.post(
        "/api/auth/login", json={"username": s.admin_username, "password": s.admin_password}
    )
    assert response.status_code == 200
    assert response.json() == {"username": s.admin_username, "role": "editor"}
    cookie = response.headers["set-cookie"].lower()
    assert "access_token=" in cookie and "httponly" in cookie and "samesite=lax" in cookie


async def test_login_wrong_password(client: AsyncClient) -> None:
    s = get_settings()
    response = await client.post(
        "/api/auth/login", json={"username": s.admin_username, "password": "wrong"}
    )
    assert response.status_code == 401


async def test_login_unknown_user(client: AsyncClient) -> None:
    response = await client.post("/api/auth/login", json={"username": "ghost", "password": "x"})
    assert response.status_code == 401


async def test_me_requires_auth(client: AsyncClient) -> None:
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_me_with_garbage_token(client: AsyncClient) -> None:
    client.cookies.set("access_token", "garbage")
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_me_after_login(viewer_client: AsyncClient) -> None:
    response = await viewer_client.get("/api/auth/me")
    assert response.status_code == 200
    assert response.json()["role"] == "viewer"


async def test_logout_clears_cookie(editor_client: AsyncClient) -> None:
    response = await editor_client.post("/api/auth/logout")
    assert response.status_code == 204
    assert (await editor_client.get("/api/auth/me")).status_code == 401
