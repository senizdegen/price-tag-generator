"""Loads everything a render needs from the database (async), then renders in the process pool."""

import math
import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.executor import run_cpu
from app.models import Asset, Product, Template
from app.rendering import pdf, preview
from app.rendering.dsl import PageSettings
from app.rendering.layout import grid
from app.rendering.pdf import parse_template
from app.rendering.units import to_mm
from app.schemas import PagePreviewRequest, PrintItem, PrintRequest, TagPreviewRequest


async def load_definition(session: AsyncSession, template_id: uuid.UUID) -> dict[str, Any]:
    template = await session.get(Template, template_id)
    if template is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Template {template_id} not found")
    return template.definition


async def _load_products(session: AsyncSession, ids: set[str]) -> dict[str, dict[str, Any]]:
    rows = (await session.scalars(select(Product).where(Product.id.in_(ids)))).all()
    found = {p.id: p.to_render_dict() for p in rows}
    missing = sorted(ids - found.keys())
    if missing:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Product(s) not found: {', '.join(missing)}")
    return found


async def _load_assets(session: AsyncSession, definition: dict[str, Any]) -> dict[str, bytes]:
    wanted = parse_template(definition).asset_ids()
    if not wanted:
        return {}
    rows = (await session.execute(select(Asset.id, Asset.data).where(Asset.id.in_(wanted)))).all()
    return {asset_id: data for asset_id, data in rows}


def page_count(definition: dict[str, Any], items: list[PrintItem], page: PageSettings) -> int:
    """Cheap layout maths done before rendering; also fails fast on tags larger than A4."""
    template = parse_template(definition)
    cols, rows = grid(
        to_mm(template.size.width, template.unit), to_mm(template.size.height, template.unit), page
    )
    return math.ceil(sum(item.copies for item in items) / (cols * rows))


async def _prepare(
    session: AsyncSession, request: PrintRequest
) -> tuple[dict[str, Any], list[tuple[dict[str, Any], int]], dict[str, bytes], int]:
    definition = await load_definition(session, request.template_id)
    pages = page_count(definition, request.items, request.page)
    products = await _load_products(session, {item.product_id for item in request.items})
    items = [(products[item.product_id], item.copies) for item in request.items]
    assets = await _load_assets(session, definition)
    return definition, items, assets, pages


async def render_pdf(session: AsyncSession, request: PrintRequest) -> tuple[bytes, int]:
    definition, items, assets, pages = await _prepare(session, request)
    page = request.page.model_dump()
    return await run_cpu(pdf.render_pdf, definition, items, page, assets), pages


async def preview_page(session: AsyncSession, request: PagePreviewRequest) -> tuple[bytes, int]:
    definition, items, assets, pages = await _prepare(session, request)
    page = request.page.model_dump()
    png = await run_cpu(
        preview.render_page_png, definition, items, page, assets, request.page_number, request.dpi
    )
    return png, pages


async def preview_tag(session: AsyncSession, request: TagPreviewRequest) -> bytes:
    if request.template is not None:
        definition = request.template
    else:
        assert request.template_id is not None
        definition = await load_definition(session, request.template_id)
    products = await _load_products(session, {request.product_id})
    assets = await _load_assets(session, definition)
    return await run_cpu(
        preview.render_tag_png, definition, products[request.product_id], assets, request.dpi
    )
