"""Loads everything a render needs through the repositories (async), then renders in the process pool."""

import math
import uuid
from typing import Any

from app.errors import NotFoundError
from app.executor import run_cpu
from app.rendering import pdf, preview
from app.rendering.dsl import PageSettings
from app.rendering.layout import grid
from app.rendering.pdf import parse_template
from app.rendering.units import to_mm
from app.repositories import Repositories
from app.schemas import PagePreviewRequest, PrintItem, PrintRequest, TagPreviewRequest


async def load_definition(repos: Repositories, template_id: uuid.UUID) -> dict[str, Any]:
    template = await repos.templates.get(template_id)
    if template is None:
        raise NotFoundError(f"Template {template_id} not found")
    return template.definition


async def _load_products(repos: Repositories, ids: set[str]) -> dict[str, dict[str, Any]]:
    found = await repos.products.get_many(ids)
    missing = sorted(ids - found.keys())
    if missing:
        raise NotFoundError(f"Product(s) not found: {', '.join(missing)}")
    return found


async def _load_assets(repos: Repositories, definition: dict[str, Any]) -> dict[str, bytes]:
    wanted = parse_template(definition).asset_ids()
    return await repos.assets.data_for(wanted) if wanted else {}


def page_count(definition: dict[str, Any], items: list[PrintItem], page: PageSettings) -> int:
    """Cheap layout maths done before rendering; also fails fast on tags larger than A4."""
    template = parse_template(definition)
    cols, rows = grid(
        to_mm(template.size.width, template.unit), to_mm(template.size.height, template.unit), page
    )
    return math.ceil(sum(item.copies for item in items) / (cols * rows))


async def _prepare(
    repos: Repositories, request: PrintRequest
) -> tuple[dict[str, Any], list[tuple[dict[str, Any], int]], dict[str, bytes], int]:
    definition = await load_definition(repos, request.template_id)
    pages = page_count(definition, request.items, request.page)
    products = await _load_products(repos, {item.product_id for item in request.items})
    items = [(products[item.product_id], item.copies) for item in request.items]
    assets = await _load_assets(repos, definition)
    return definition, items, assets, pages


async def render_pdf(repos: Repositories, request: PrintRequest) -> tuple[bytes, int]:
    definition, items, assets, pages = await _prepare(repos, request)
    page = request.page.model_dump()
    return await run_cpu(pdf.render_pdf, definition, items, page, assets), pages


async def preview_page(repos: Repositories, request: PagePreviewRequest) -> tuple[bytes, int]:
    definition, items, assets, pages = await _prepare(repos, request)
    page = request.page.model_dump()
    png = await run_cpu(
        preview.render_page_png, definition, items, page, assets, request.page_number, request.dpi
    )
    return png, pages


async def preview_tag(repos: Repositories, request: TagPreviewRequest) -> bytes:
    if request.template is not None:
        definition = request.template
    else:
        assert request.template_id is not None
        definition = await load_definition(repos, request.template_id)
    products = await _load_products(repos, {request.product_id})
    assets = await _load_assets(repos, definition)
    return await run_cpu(
        preview.render_tag_png, definition, products[request.product_id], assets, request.dpi
    )
