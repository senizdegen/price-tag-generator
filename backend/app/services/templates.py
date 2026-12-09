"""Template use cases: validation and CRUD on top of the repository interfaces."""

import uuid
from typing import Any

from app.domain import TemplateRecord
from app.errors import ConflictError, NotFoundError
from app.rendering.dsl import QrElement, TemplateDefinition, TextElement
from app.rendering.errors import RenderError
from app.rendering.pdf import parse_template
from app.rendering.placeholders import fill
from app.repositories import Repositories


async def validate_definition(repos: Repositories, definition: dict[str, Any]) -> dict[str, Any]:
    """Full check before a template is stored: structure, referenced images, placeholders.

    Raises RenderError (→ 422) with a message that names the offending field or asset.
    Returns the normalised definition (defaults filled in).
    """
    template = parse_template(definition)

    wanted = template.asset_ids()
    if wanted:
        missing = sorted(wanted - await repos.assets.existing_ids(wanted))
        if missing:
            raise RenderError(f"Unknown image asset(s): {', '.join(missing)}")

    sample = await repos.products.first()
    if sample is not None:
        check_placeholders(template, sample)

    normalised: dict[str, Any] = template.model_dump(mode="json")
    return normalised


def check_placeholders(template: TemplateDefinition, product: dict[str, Any]) -> None:
    for element in template.elements:
        try:
            if isinstance(element, TextElement):
                fill(element.text, product)
            elif isinstance(element, QrElement):
                fill(element.data, product)
        except RenderError as exc:
            raise RenderError(f"Element '{element.id}': {exc}") from exc


async def get_template(repos: Repositories, template_id: uuid.UUID) -> TemplateRecord:
    template = await repos.templates.get(template_id)
    if template is None:
        raise NotFoundError(f"Template {template_id} not found")
    return template


async def create_template(repos: Repositories, name: str, definition: dict[str, Any]) -> TemplateRecord:
    if await repos.templates.name_taken(name):
        raise ConflictError(f"Template '{name}' already exists")
    return await repos.templates.create(name, await validate_definition(repos, definition))


async def update_template(
    repos: Repositories, template_id: uuid.UUID, name: str, definition: dict[str, Any]
) -> TemplateRecord:
    await get_template(repos, template_id)
    if await repos.templates.name_taken(name, exclude=template_id):
        raise ConflictError(f"Template '{name}' already exists")
    updated = await repos.templates.update(template_id, name, await validate_definition(repos, definition))
    if updated is None:
        raise NotFoundError(f"Template {template_id} not found")
    return updated


async def delete_template(repos: Repositories, template_id: uuid.UUID) -> None:
    if not await repos.templates.delete(template_id):
        raise NotFoundError(f"Template {template_id} not found")
