"""Idempotent demo data: products from samples/products.json, sample templates and icons,
and the two demo accounts from settings. Run with `python -m app.seed`."""

import asyncio
import json
import logging

from app.config import Settings, get_settings
from app.db import SessionLocal
from app.domain import AssetInfo
from app.repositories import Repositories
from app.repositories.postgres import postgres_repositories
from app.security import hash_password, verify_password

log = logging.getLogger("seed")


async def seed(repos: Repositories, settings: Settings) -> None:
    products = json.loads(settings.products_json.read_text(encoding="utf-8"))
    await repos.products.upsert_many(products)

    icons = sorted((settings.seed_dir / "assets").glob("*.png"))
    present = await repos.assets.existing_ids({p.stem for p in icons})
    for path in icons:
        if path.stem not in present:
            await repos.assets.add(AssetInfo(path.stem, path.stem, "image/png"), path.read_bytes())

    # Sample templates are added only into an empty library, so templates a user deleted
    # do not come back on the next restart.
    if await repos.templates.is_empty():
        for path in sorted((settings.seed_dir / "templates").glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            await repos.templates.create(data.pop("name"), data)

    for username, password, role in (
        (settings.admin_username, settings.admin_password, "editor"),
        (settings.viewer_username, settings.viewer_password, "viewer"),
    ):
        # The env is the source of truth for the demo accounts: a changed password is applied.
        user = await repos.users.get_by_username(username)
        if user is None:
            await repos.users.create(username, hash_password(password), role)
        elif not verify_password(password, user.password_hash):
            await repos.users.set_password_hash(user.id, hash_password(password))

    log.info("seed complete: %d products", len(products))


async def _main() -> None:
    async with SessionLocal() as session:
        await seed(postgres_repositories(session), get_settings())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_main())
