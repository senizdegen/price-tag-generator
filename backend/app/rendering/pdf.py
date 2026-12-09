"""Pure, synchronous PDF rendering. Arguments are plain dicts/bytes so that the functions can
run in a worker process (see app.executor)."""

from io import BytesIO
from typing import Any

from pydantic import ValidationError
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

from app.rendering.dsl import PageSettings, TemplateDefinition
from app.rendering.elements import draw_tag
from app.rendering.errors import RenderError
from app.rendering.layout import slots
from app.rendering.units import mm_to_pt, to_mm

CUT_LINE_COLOR = "#999999"

Item = tuple[dict[str, Any], int]  # (product, copies)


def _describe(exc: ValidationError) -> str:
    parts = []
    for error in exc.errors()[:5]:
        location = ".".join(str(p) for p in error["loc"])
        parts.append(f"{location}: {error['msg']}" if location else error["msg"])
    return "Invalid template: " + "; ".join(parts)


def parse_template(definition: dict[str, Any]) -> TemplateDefinition:
    try:
        return TemplateDefinition.model_validate(definition)
    except ValidationError as exc:
        raise RenderError(_describe(exc)) from exc


def _parse_page(page: dict[str, Any]) -> PageSettings:
    try:
        return PageSettings.model_validate(page)
    except ValidationError as exc:
        raise RenderError(_describe(exc)) from exc


def render_pdf(
    definition: dict[str, Any],
    items: list[Item],
    page: dict[str, Any],
    assets: dict[str, bytes],
) -> bytes:
    template = parse_template(definition)
    settings = _parse_page(page)
    if not items:
        raise RenderError("Nothing to print: add at least one product")
    for product, copies in items:
        if copies < 1:
            raise RenderError(f"Copies for '{product.get('id')}' must be at least 1")

    tag_w = to_mm(template.size.width, template.unit)
    tag_h = to_mm(template.size.height, template.unit)
    sequence = [product for product, copies in items for _ in range(copies)]
    placements = slots(len(sequence), tag_w, tag_h, settings)

    buffer = BytesIO()
    canvas = Canvas(buffer, pagesize=A4)
    canvas.setTitle("Price tags")
    page_height = A4[1]
    current_page = 0
    for product, slot in zip(sequence, placements, strict=True):
        if slot.page != current_page:
            canvas.showPage()
            current_page = slot.page
        x, y_top = mm_to_pt(slot.x_mm), page_height - mm_to_pt(slot.y_mm)
        draw_tag(canvas, template, product, assets, x, y_top)
        if settings.cut_lines:
            canvas.saveState()
            canvas.setDash([3, 2])
            canvas.setLineWidth(0.5)
            canvas.setStrokeColor(HexColor(CUT_LINE_COLOR))
            canvas.rect(x, y_top - mm_to_pt(tag_h), mm_to_pt(tag_w), mm_to_pt(tag_h))
            canvas.restoreState()
    canvas.save()
    return buffer.getvalue()


def render_tag_pdf(
    definition: dict[str, Any], product: dict[str, Any], assets: dict[str, bytes]
) -> bytes:
    """A single tag on a page of exactly the tag's size (used for previews)."""
    template = parse_template(definition)
    width = mm_to_pt(to_mm(template.size.width, template.unit))
    height = mm_to_pt(to_mm(template.size.height, template.unit))
    buffer = BytesIO()
    canvas = Canvas(buffer, pagesize=(width, height))
    draw_tag(canvas, template, product, assets, 0, height)
    canvas.save()
    return buffer.getvalue()
