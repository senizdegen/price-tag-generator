"""PostgreSQL implementation of the repository interfaces (SQLAlchemy async). Each write commits."""

import uuid
from collections.abc import Collection, Sequence
from typing import Any

from sqlalchemy import exists, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import AssetInfo, ProductData, TemplateRecord, UserRecord
from app.errors import ConflictError
from app.models import Asset, Product, Template, User
from app.repositories import Repositories


def _template(row: Template) -> TemplateRecord:
    return TemplateRecord(id=row.id, name=row.name, definition=row.definition, updated_at=row.updated_at)


def _asset(row: Asset) -> AssetInfo:
    return AssetInfo(id=row.id, name=row.name, content_type=row.content_type)


def _user(row: User) -> UserRecord:
    return UserRecord(id=str(row.id), username=row.username, password_hash=row.password_hash, role=row.role)


class PgProducts:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[ProductData]:
        rows = await self.session.scalars(select(Product).order_by(Product.name))
        return [p.to_render_dict() for p in rows]

    async def get(self, product_id: str) -> ProductData | None:
        row = await self.session.get(Product, product_id)
        return row.to_render_dict() if row else None

    async def get_many(self, ids: Collection[str]) -> dict[str, ProductData]:
        rows = await self.session.scalars(select(Product).where(Product.id.in_(ids)))
        return {p.id: p.to_render_dict() for p in rows}

    async def first(self) -> ProductData | None:
        row = await self.session.scalar(select(Product).order_by(Product.id).limit(1))
        return row.to_render_dict() if row else None

    async def upsert_many(self, products: Sequence[ProductData]) -> None:
        for data in products:
            await self.session.merge(Product.from_dict(data))
        await self.session.commit()


class PgTemplates:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[TemplateRecord]:
        rows = await self.session.scalars(select(Template).order_by(Template.name))
        return [_template(t) for t in rows]

    async def get(self, template_id: uuid.UUID) -> TemplateRecord | None:
        row = await self.session.get(Template, template_id)
        return _template(row) if row else None

    async def is_empty(self) -> bool:
        return not await self.session.scalar(select(exists().select_from(Template)))

    async def name_taken(self, name: str, exclude: uuid.UUID | None = None) -> bool:
        query = exists().where(Template.name == name)
        if exclude is not None:
            query = query.where(Template.id != exclude)
        return bool(await self.session.scalar(select(query)))

    async def _commit(self, row: Template) -> TemplateRecord:
        # The unique index is the real guard: it also catches two concurrent saves of one name.
        name = row.name  # read before a rollback expires the row
        try:
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            raise ConflictError(f"Template '{name}' already exists") from None
        await self.session.refresh(row)
        return _template(row)

    async def create(self, name: str, definition: dict[str, Any]) -> TemplateRecord:
        row = Template(name=name, definition=definition)
        self.session.add(row)
        return await self._commit(row)

    async def update(
        self, template_id: uuid.UUID, name: str, definition: dict[str, Any]
    ) -> TemplateRecord | None:
        row = await self.session.get(Template, template_id)
        if row is None:
            return None
        row.name, row.definition = name, definition
        return await self._commit(row)

    async def delete(self, template_id: uuid.UUID) -> bool:
        row = await self.session.get(Template, template_id)
        if row is None:
            return False
        await self.session.delete(row)
        await self.session.commit()
        return True


class PgAssets:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[AssetInfo]:
        rows = await self.session.scalars(select(Asset).order_by(Asset.name))
        return [_asset(a) for a in rows]

    async def get(self, asset_id: str) -> tuple[AssetInfo, bytes] | None:
        row = await self.session.get(Asset, asset_id)
        return (_asset(row), row.data) if row else None

    async def existing_ids(self, ids: Collection[str]) -> set[str]:
        return set(await self.session.scalars(select(Asset.id).where(Asset.id.in_(ids))))

    async def data_for(self, ids: Collection[str]) -> dict[str, bytes]:
        rows = await self.session.execute(select(Asset.id, Asset.data).where(Asset.id.in_(ids)))
        return {asset_id: data for asset_id, data in rows}

    async def add(self, info: AssetInfo, data: bytes) -> None:
        self.session.add(Asset(id=info.id, name=info.name, content_type=info.content_type, data=data))
        await self.session.commit()


class PgUsers:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: str) -> UserRecord | None:
        if not user_id.isdigit():
            return None
        row = await self.session.get(User, int(user_id))
        return _user(row) if row else None

    async def get_by_username(self, username: str) -> UserRecord | None:
        row = await self.session.scalar(select(User).where(User.username == username))
        return _user(row) if row else None

    async def create(self, username: str, password_hash: str, role: str) -> UserRecord:
        row = User(username=username, password_hash=password_hash, role=role)
        self.session.add(row)
        await self.session.commit()
        return _user(row)

    async def set_password_hash(self, user_id: str, password_hash: str) -> None:
        row = await self.session.get(User, int(user_id))
        if row is not None:
            row.password_hash = password_hash
            await self.session.commit()


def postgres_repositories(session: AsyncSession) -> Repositories:
    return Repositories(
        products=PgProducts(session),
        templates=PgTemplates(session),
        assets=PgAssets(session),
        users=PgUsers(session),
    )
