"""Repository interfaces (ports). Services depend only on these Protocols; a storage backend is a
module that implements them (postgres.py, memory.py). Adding MongoDB = one more module that passes
tests/repositories/test_contract.py, plus one line in app.deps.get_repositories."""

import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any, Protocol

from app.domain import AssetInfo, ProductData, TemplateRecord, UserRecord


class ProductRepository(Protocol):
    async def all(self) -> list[ProductData]:
        """Ordered by name."""
        ...

    async def get(self, product_id: str) -> ProductData | None: ...

    async def get_many(self, ids: Collection[str]) -> dict[str, ProductData]:
        """Found products by id; missing ids are simply absent."""
        ...

    async def first(self) -> ProductData | None:
        """Any one product (used as a sample to validate placeholders)."""
        ...

    async def upsert_many(self, products: Sequence[ProductData]) -> None: ...


class TemplateRepository(Protocol):
    async def all(self) -> list[TemplateRecord]:
        """Ordered by name."""
        ...

    async def get(self, template_id: uuid.UUID) -> TemplateRecord | None: ...

    async def is_empty(self) -> bool: ...

    async def name_taken(self, name: str, exclude: uuid.UUID | None = None) -> bool: ...

    async def create(self, name: str, definition: dict[str, Any]) -> TemplateRecord:
        """Raises ConflictError if the name is taken."""
        ...

    async def update(
        self, template_id: uuid.UUID, name: str, definition: dict[str, Any]
    ) -> TemplateRecord | None:
        """None if the template does not exist; ConflictError if the name is taken."""
        ...

    async def delete(self, template_id: uuid.UUID) -> bool:
        """False if there was nothing to delete."""
        ...


class AssetRepository(Protocol):
    async def all(self) -> list[AssetInfo]:
        """Ordered by name, without the bytes."""
        ...

    async def get(self, asset_id: str) -> tuple[AssetInfo, bytes] | None: ...

    async def existing_ids(self, ids: Collection[str]) -> set[str]: ...

    async def data_for(self, ids: Collection[str]) -> dict[str, bytes]: ...

    async def add(self, info: AssetInfo, data: bytes) -> None: ...


class UserRepository(Protocol):
    async def get(self, user_id: str) -> UserRecord | None:
        """None for unknown or malformed ids."""
        ...

    async def get_by_username(self, username: str) -> UserRecord | None: ...

    async def create(self, username: str, password_hash: str, role: str) -> UserRecord: ...

    async def set_password_hash(self, user_id: str, password_hash: str) -> None: ...


@dataclass(frozen=True)
class Repositories:
    products: ProductRepository
    templates: TemplateRepository
    assets: AssetRepository
    users: UserRepository
