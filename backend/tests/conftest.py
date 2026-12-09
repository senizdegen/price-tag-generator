import json
from typing import Any

import pytest

from app.config import get_settings


@pytest.fixture(scope="session")
def products() -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = json.loads(get_settings().products_json.read_text(encoding="utf-8"))
    return data


@pytest.fixture(scope="session")
def samsung(products: list[dict[str, Any]]) -> dict[str, Any]:
    return products[0]


@pytest.fixture(scope="session")
def airpods(products: list[dict[str, Any]]) -> dict[str, Any]:
    return products[2]


@pytest.fixture(scope="session")
def png_asset() -> bytes:
    from io import BytesIO

    from PIL import Image

    buffer = BytesIO()
    Image.new("RGBA", (16, 16), (138, 43, 226, 255)).save(buffer, format="PNG")
    return buffer.getvalue()


# --- database -------------------------------------------------------------------------------
# Tests marked `db` run against a real Postgres (docker compose `db` creates `pricetags_test`).

import os  # noqa: E402
from collections.abc import AsyncIterator  # noqa: E402

from sqlalchemy.ext.asyncio import (  # noqa: E402
    AsyncEngine,
    AsyncSession,
    create_async_engine,
)

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5432/pricetags_test"
)


@pytest.fixture(scope="session")
async def engine() -> AsyncIterator[AsyncEngine]:
    import app.models  # noqa: F401  (register tables)
    from app.db import Base

    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
async def session(engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Each test runs inside a transaction that is rolled back afterwards."""
    async with engine.connect() as conn:
        transaction = await conn.begin()
        session = AsyncSession(bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            await session.close()
            await transaction.rollback()


# --- HTTP clients ---------------------------------------------------------------------------

from httpx import ASGITransport, AsyncClient  # noqa: E402


@pytest.fixture
async def seeded(session: AsyncSession) -> AsyncSession:
    from app.repositories.postgres import postgres_repositories
    from app.seed import seed

    await seed(postgres_repositories(session), get_settings())
    return session


@pytest.fixture
async def client(seeded: AsyncSession) -> AsyncIterator[AsyncClient]:
    from app.db import get_session
    from app.main import app

    async def override() -> AsyncIterator[AsyncSession]:
        yield seeded

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def _login(client: AsyncClient, username: str, password: str) -> AsyncClient:
    response = await client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return client


@pytest.fixture
async def editor_client(client: AsyncClient) -> AsyncClient:
    s = get_settings()
    return await _login(client, s.admin_username, s.admin_password)


@pytest.fixture
async def viewer_client(client: AsyncClient) -> AsyncClient:
    s = get_settings()
    return await _login(client, s.viewer_username, s.viewer_password)


async def template_id(client: AsyncClient, prefix: str) -> str:
    """Id of a seeded template whose name starts with `prefix`."""
    templates = (await client.get("/api/templates")).json()
    return next(t["id"] for t in templates if t["name"].startswith(prefix))
