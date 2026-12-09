from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Asset, Product, Template, User
from app.repositories.postgres import postgres_repositories
from app.security import verify_password
from app.seed import seed


def test_product_render_dict(samsung: dict[str, Any]) -> None:
    assert Product.from_dict(samsung).to_render_dict() == samsung


@pytest.mark.db
async def test_seed_idempotent(session: AsyncSession) -> None:
    settings = get_settings()
    await seed(postgres_repositories(session), settings)
    await seed(postgres_repositories(session), settings)

    async def count(model: Any) -> int:
        return int(await session.scalar(select(func.count()).select_from(model)) or 0)

    assert await count(Product) == 3
    assert await count(Template) == 3
    assert await count(User) == 2
    assert await count(Asset) >= 3

    admin = await session.scalar(select(User).where(User.username == settings.admin_username))
    assert admin is not None and admin.role == "editor"
    assert verify_password(settings.admin_password, admin.password_hash)


@pytest.mark.db
async def test_seed_applies_changed_admin_password(session: AsyncSession) -> None:
    settings = get_settings()
    await seed(postgres_repositories(session), settings)
    changed = settings.model_copy(update={"admin_password": "n3w-Strong-pass"})
    await seed(postgres_repositories(session), changed)

    admin = await session.scalar(select(User).where(User.username == settings.admin_username))
    assert admin is not None
    assert verify_password("n3w-Strong-pass", admin.password_hash)
