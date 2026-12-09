"""Grid layout of equally sized tags on A4 sheets (all values in millimetres)."""

import math
from typing import NamedTuple

from app.rendering.dsl import PageSettings
from app.rendering.errors import LayoutError

A4_WIDTH_MM = 210.0
A4_HEIGHT_MM = 297.0
_EPS = 1e-9


class Slot(NamedTuple):
    page: int
    x_mm: float
    y_mm: float  # from the top edge of the sheet


def _fit(available: float, size: float, gap: float) -> int:
    return math.floor((available + gap) / (size + gap) + _EPS)


def grid(tag_w_mm: float, tag_h_mm: float, page: PageSettings) -> tuple[int, int]:
    cols = _fit(A4_WIDTH_MM - 2 * page.margin, tag_w_mm, page.gap)
    rows = _fit(A4_HEIGHT_MM - 2 * page.margin, tag_h_mm, page.gap)
    if cols < 1 or rows < 1:
        raise LayoutError(
            f"Price tag {tag_w_mm:g}×{tag_h_mm:g} mm does not fit on an A4 sheet "
            f"({A4_WIDTH_MM:g}×{A4_HEIGHT_MM:g} mm) with {page.margin:g} mm margins"
        )
    return cols, rows


def slots(count: int, tag_w_mm: float, tag_h_mm: float, page: PageSettings) -> list[Slot]:
    cols, rows = grid(tag_w_mm, tag_h_mm, page)
    per_page = cols * rows
    result: list[Slot] = []
    for index in range(count):
        page_index, cell = divmod(index, per_page)
        row, col = divmod(cell, cols)
        result.append(
            Slot(
                page_index,
                page.margin + col * (tag_w_mm + page.gap),
                page.margin + row * (tag_h_mm + page.gap),
            )
        )
    return result
