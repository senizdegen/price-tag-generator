"""PNG previews are rasterised from the very same PDF that gets printed, so they always match."""

from typing import Any

import pymupdf

from app.rendering.errors import RenderError
from app.rendering.pdf import Item, render_sheet_pdf, render_tag_pdf


def _rasterize(pdf: bytes, page_number: int, dpi: int) -> bytes:
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        if not 1 <= page_number <= doc.page_count:
            raise RenderError(f"Page {page_number} does not exist (document has {doc.page_count})")
        png: bytes = doc[page_number - 1].get_pixmap(dpi=dpi).tobytes("png")
    return png


def render_tag_png(
    definition: dict[str, Any], product: dict[str, Any], assets: dict[str, bytes], dpi: int = 150
) -> bytes:
    return _rasterize(render_tag_pdf(definition, product, assets), 1, dpi)


def render_page_png(
    definition: dict[str, Any],
    items: list[Item],
    page: dict[str, Any],
    assets: dict[str, bytes],
    page_number: int = 1,
    dpi: int = 100,
) -> bytes:
    return _rasterize(render_sheet_pdf(definition, items, page, assets, page_number), 1, dpi)
