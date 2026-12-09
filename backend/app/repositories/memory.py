"""In-memory implementation of the repository interfaces: fast service tests, and living proof
that nothing above this layer depends on PostgreSQL."""

import copy
import uuid
from collections.abc import Collection, Sequence
from datetime import UTC, datetime
from typing import Any

from app.domain import AssetInfo, ProductData, TemplateRecord, UserRecord
from app.errors import ConflictError
from app.repositories import Repositories


class MemoryProducts:
    def __init__(self) -> None:
        self.rows: dict[str, ProductData] = {}

    async def all(self) -> list[ProductData]:
        return [copy.deepcopy(p) for p in sorted(self.rows.values(), key=lambda p: p["name"])]

    async def get(self, product_id: str) -> ProductData | None:
        row = self.rows.get(product_id)
        return copy.deepcopy(row) if row else None

    async def get_many(self, ids: Collection[str]) -> dict[str, ProductData]:
        return {i: copy.deepcopy(self.rows[i]) for i in ids if i in self.rows}

    async def first(self) -> ProductData | None:
        return await self.get(min(self.rows)) if self.rows else None

    async def upsert_many(self, products: Sequence[ProductData]) -> None:
        for p in products:
            self.rows[p["id"]] = copy.deepcopy(p)


class MemoryTemplates:
    def __init__(self) -> None:
        self.rows: dict[uuid.UUID, TemplateRecord] = {}

    async def all(self) -> list[TemplateRecord]:
        return sorted(self.rows.values(), key=lambda t: t.name)

    async def get(self, template_id: uuid.UUID) -> TemplateRecord | None:
        return self.rows.get(template_id)

    async def is_empty(self) -> bool:
        return not self.rows

    async def name_taken(self, name: str, exclude: uuid.UUID | None = None) -> bool:
        return any(t.name == name and t.id != exclude for t in self.rows.values())

    async def _store(self, template_id: uuid.UUID, name: str, definition: dict[str, Any]) -> TemplateRecord:
        if await self.name_taken(name, exclude=template_id):
            raise ConflictError(f"Template '{name}' already exists")
        record = TemplateRecord(template_id, name, copy.deepcopy(definition), datetime.now(UTC))
        self.rows[template_id] = record
        return record

    async def create(self, name: str, definition: dict[str, Any]) -> TemplateRecord:
        return await self._store(uuid.uuid4(), name, definition)

    async def update(
        self, template_id: uuid.UUID, name: str, definition: dict[str, Any]
    ) -> TemplateRecord | None:
        if template_id not in self.rows:
            return None
        return await self._store(template_id, name, definition)

    async def delete(self, template_id: uuid.UUID) -> bool:
        return self.rows.pop(template_id, None) is not None


class MemoryAssets:
    def __init__(self) -> None:
        self.rows: dict[str, tuple[AssetInfo, bytes]] = {}

    async def all(self) -> list[AssetInfo]:
        return sorted((info for info, _ in self.rows.values()), key=lambda a: a.name)

    async def get(self, asset_id: str) -> tuple[AssetInfo, bytes] | None:
        return self.rows.get(asset_id)

    async def existing_ids(self, ids: Collection[str]) -> set[str]:
        return {i for i in ids if i in self.rows}

    async def data_for(self, ids: Collection[str]) -> dict[str, bytes]:
        return {i: self.rows[i][1] for i in ids if i in self.rows}

    async def add(self, info: AssetInfo, data: bytes) -> None:
        self.rows[info.id] = (info, data)


class MemoryUsers:
    def __init__(self) -> None:
        self.rows: dict[str, UserRecord] = {}

    async def get(self, user_id: str) -> UserRecord | None:
        return self.rows.get(user_id)

    async def get_by_username(self, username: str) -> UserRecord | None:
        return next((u for u in self.rows.values() if u.username == username), None)

    async def create(self, username: str, password_hash: str, role: str) -> UserRecord:
        user = UserRecord(str(len(self.rows) + 1), username, password_hash, role)
        self.rows[user.id] = user
        return user

    async def set_password_hash(self, user_id: str, password_hash: str) -> None:
        user = self.rows[user_id]
        self.rows[user_id] = UserRecord(user.id, user.username, password_hash, user.role)


def memory_repositories() -> Repositories:
    return Repositories(
        products=MemoryProducts(), templates=MemoryTemplates(), assets=MemoryAssets(), users=MemoryUsers()
    )
