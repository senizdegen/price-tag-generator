from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Asset, Product
from app.rendering.dsl import QrElement, TemplateDefinition, TextElement
from app.rendering.errors import RenderError
from app.rendering.pdf import parse_template
from app.rendering.placeholders import fill


async def validate_definition(session: AsyncSession, definition: dict[str, Any]) -> dict[str, Any]:
    """Full check before a template is stored: structure, referenced images, placeholders.

    Raises RenderError (→ 422) with a message that names the offending field or asset.
    Returns the normalised definition (defaults filled in).
    """
    template = parse_template(definition)

    wanted = template.asset_ids()
    if wanted:
        found = set((await session.scalars(select(Asset.id).where(Asset.id.in_(wanted)))).all())
        missing = sorted(wanted - found)
        if missing:
            raise RenderError(f"Unknown image asset(s): {', '.join(missing)}")

    sample = await session.scalar(select(Product).order_by(Product.id).limit(1))
    if sample is not None:
        check_placeholders(template, sample.to_render_dict())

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
