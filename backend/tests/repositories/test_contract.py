"""One contract, every storage backend: services only rely on what these tests pin down.
A new backend (MongoDB, …) is ready when it passes this file."""

import uuid
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import AssetInfo
from app.errors import ConflictError
from app.repositories import Repositories
from app.repositories.memory import memory_repositories
from app.repositories.postgres import postgres_repositories


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.db)])
def repos(request: pytest.FixtureRequest) -> Repositories:
    if request.param == "memory":
        return memory_repositories()
    session: AsyncSession = request.getfixturevalue("session")
    return postgres_repositories(session)


async def test_products_roundtrip(
    repos: Repositories, samsung: dict[str, Any], airpods: dict[str, Any]
) -> None:
    await repos.products.upsert_many([samsung, airpods])
    await repos.products.upsert_many([{**samsung, "name": "Renamed"}])

    assert await repos.products.get(samsung["id"]) == {**samsung, "name": "Renamed"}
    assert await repos.products.get("missing") is None
    assert set(await repos.products.get_many({samsung["id"], "missing"})) == {samsung["id"]}
    assert [p["name"] for p in await repos.products.all()] == sorted([airpods["name"], "Renamed"])
    assert await repos.products.first() is not None


async def test_templates_crud(repos: Repositories) -> None:
    assert await repos.templates.is_empty()
    created = await repos.templates.create("B", {"unit": "mm"})
    await repos.templates.create("A", {"unit": "cm"})

    assert not await repos.templates.is_empty()
    assert [t.name for t in await repos.templates.all()] == ["A", "B"]
    assert await repos.templates.get(created.id) == created
    assert await repos.templates.name_taken("A")
    assert not await repos.templates.name_taken("B", exclude=created.id)

    updated = await repos.templates.update(created.id, "C", {"unit": "cm"})
    assert updated is not None and (updated.name, updated.definition) == ("C", {"unit": "cm"})
    assert await repos.templates.update(uuid.uuid4(), "X", {}) is None

    assert await repos.templates.delete(created.id)
    assert not await repos.templates.delete(created.id)
    assert await repos.templates.get(created.id) is None


async def test_template_duplicate_name_is_conflict(repos: Repositories) -> None:
    first = await repos.templates.create("Same", {})
    other = await repos.templates.create("Other", {})
    with pytest.raises(ConflictError):
        await repos.templates.create("Same", {})
    with pytest.raises(ConflictError):
        await repos.templates.update(other.id, "Same", {})
    assert await repos.templates.get(first.id) is not None


async def test_assets(repos: Repositories, png_asset: bytes) -> None:
    info = AssetInfo(id="logo", name="logo.png", content_type="image/png")
    await repos.assets.add(info, png_asset)

    assert await repos.assets.all() == [info]
    assert await repos.assets.get("logo") == (info, png_asset)
    assert await repos.assets.get("missing") is None
    assert await repos.assets.existing_ids({"logo", "missing"}) == {"logo"}
    assert await repos.assets.data_for({"logo"}) == {"logo": png_asset}


async def test_users(repos: Repositories) -> None:
    user = await repos.users.create("alice", "hash-1", "editor")

    assert await repos.users.get_by_username("alice") == user
    assert await repos.users.get(user.id) == user
    assert await repos.users.get("999999") is None
    assert await repos.users.get("not-an-id") is None

    await repos.users.set_password_hash(user.id, "hash-2")
    fetched = await repos.users.get(user.id)
    assert fetched is not None and fetched.password_hash == "hash-2"
