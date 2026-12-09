"""Idempotent demo data: products from samples/products.json, sample templates and icons,
and the two demo accounts from settings. Run with `python -m app.seed`."""

import asyncio
import json
import logging

from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import SessionLocal
from app.models import Asset, Product, Template, User
from app.security import hash_password, verify_password

log = logging.getLogger("seed")


async def seed(session: AsyncSession, settings: Settings) -> None:
    products = json.loads(settings.products_json.read_text(encoding="utf-8"))
    for data in products:
        await session.merge(Product.from_dict(data))

    for path in sorted((settings.seed_dir / "assets").glob("*.png")):
        if await session.get(Asset, path.stem) is None:
            session.add(Asset(id=path.stem, name=path.stem, content_type="image/png", data=path.read_bytes()))

    # Sample templates are added only into an empty library, so templates a user deleted
    # do not come back on the next restart.
    if not await session.scalar(select(exists().select_from(Template))):
        for path in sorted((settings.seed_dir / "templates").glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            session.add(Template(name=data.pop("name"), definition=data))

    for username, password, role in (
        (settings.admin_username, settings.admin_password, "editor"),
        (settings.viewer_username, settings.viewer_password, "viewer"),
    ):
        # The env is the source of truth for the demo accounts: a changed password is applied.
        user = await session.scalar(select(User).where(User.username == username))
        if user is None:
            session.add(User(username=username, password_hash=hash_password(password), role=role))
        elif not verify_password(password, user.password_hash):
            user.password_hash = hash_password(password)

    await session.commit()
    log.info("seed complete: %d products", len(products))


async def _main() -> None:
    async with SessionLocal() as session:
        await seed(session, get_settings())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_main())
