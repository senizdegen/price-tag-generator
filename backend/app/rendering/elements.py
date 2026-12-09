"""Draws one price tag onto a reportlab canvas."""

import hashlib
from functools import lru_cache
from io import BytesIO
from typing import Any

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas

from app.rendering.dsl import (
    EllipseElement,
    ImageElement,
    LineElement,
    QrElement,
    RectElement,
    TemplateDefinition,
    TextElement,
)
from app.rendering.errors import RenderError
from app.rendering.fonts import CAP_HEIGHT, FONT_BOLD, FONT_REGULAR, register_fonts
from app.rendering.placeholders import fill
from app.rendering.units import to_pt

ELLIPSIS = "…"

register_fonts()


class _Frame:
    """Maps template coordinates (unit, top-left origin) to page points (bottom-left origin)."""

    def __init__(self, unit: Any, x_pt: float, y_top_pt: float) -> None:
        self.unit = unit
        self.x_pt = x_pt
        self.y_top_pt = y_top_pt

    def len(self, value: float) -> float:
        return to_pt(value, self.unit)

    def x(self, value: float) -> float:
        return self.x_pt + self.len(value)

    def y(self, value: float) -> float:
        return self.y_top_pt - self.len(value)


def draw_tag(
    c: Canvas,
    definition: TemplateDefinition,
    product: dict[str, Any],
    assets: dict[str, bytes],
    x_pt: float,
    y_top_pt: float,
) -> None:
    frame = _Frame(definition.unit, x_pt, y_top_pt)
    width = frame.len(definition.size.width)
    height = frame.len(definition.size.height)

    c.saveState()
    clip = c.beginPath()
    clip.rect(x_pt, y_top_pt - height, width, height)
    c.clipPath(clip, stroke=0, fill=0)

    if definition.background:
        c.setFillColor(HexColor(definition.background))
        c.rect(x_pt, y_top_pt - height, width, height, stroke=0, fill=1)

    for element in definition.elements:
        c.saveState()
        match element:
            case TextElement():
                _draw_text(c, frame, element, product)
            case RectElement():
                _draw_rect(c, frame, element)
            case EllipseElement():
                _draw_ellipse(c, frame, element)
            case LineElement():
                _draw_line(c, frame, element)
            case QrElement():
                _draw_qr(c, frame, element, product)
            case ImageElement():
                _draw_image(c, frame, element, assets)
        c.restoreState()

    c.restoreState()


def _apply_paint(
    c: Canvas, fill_color: str | None, stroke: str | None, stroke_width: float
) -> tuple[int, int]:
    do_fill = fill_color is not None
    do_stroke = stroke is not None and stroke_width > 0
    if fill_color:
        c.setFillColor(HexColor(fill_color))
    if stroke and do_stroke:
        c.setStrokeColor(HexColor(stroke))
        c.setLineWidth(stroke_width)
    return int(do_stroke), int(do_fill)


def _draw_rect(c: Canvas, frame: _Frame, e: RectElement) -> None:
    stroke, fill_ = _apply_paint(c, e.fill, e.stroke, e.stroke_width)
    if not (stroke or fill_):
        return
    if e.dash:
        c.setDash(e.dash)
    w, h = frame.len(e.width), frame.len(e.height)
    x, y = frame.x(e.x), frame.y(e.y) - h
    radius = min(frame.len(e.radius), w / 2, h / 2)
    if radius > 0:
        c.roundRect(x, y, w, h, radius, stroke=stroke, fill=fill_)
    else:
        c.rect(x, y, w, h, stroke=stroke, fill=fill_)


def _draw_ellipse(c: Canvas, frame: _Frame, e: EllipseElement) -> None:
    stroke, fill_ = _apply_paint(c, e.fill, e.stroke, e.stroke_width)
    if stroke or fill_:
        c.ellipse(
            frame.x(e.x),
            frame.y(e.y + e.height),
            frame.x(e.x + e.width),
            frame.y(e.y),
            stroke=stroke,
            fill=fill_,
        )


def _draw_line(c: Canvas, frame: _Frame, e: LineElement) -> None:
    c.setStrokeColor(HexColor(e.stroke))
    c.setLineWidth(e.stroke_width)
    if e.dash:
        c.setDash(e.dash)
    c.line(frame.x(e.x), frame.y(e.y), frame.x(e.x2), frame.y(e.y2))


def _draw_qr(c: Canvas, frame: _Frame, e: QrElement, product: dict[str, Any]) -> None:
    data = fill(e.data, product)
    if not data:
        raise RenderError(f"QR element '{e.id}' has empty data")
    size = frame.len(e.size)
    x, y = frame.x(e.x), frame.y(e.y) - size
    if e.background:
        c.setFillColor(HexColor(e.background))
        c.rect(x, y, size, size, stroke=0, fill=1)
    # Each distinct QR is drawn once into a PDF form (XObject) and then reused, so 1000 copies
    # of a product cost one QR in file size and render time.
    form = f"qr-{hashlib.sha1(f'{data}|{e.color}|{size:.3f}'.encode()).hexdigest()[:16]}"
    defined: set[str] = c.__dict__.setdefault("_qr_forms", set())
    if form not in defined:
        c.beginForm(form, lowerx=0, lowery=0, upperx=size, uppery=size)
        renderPDF.draw(qr_drawing(data, e.color, size), c, 0, 0)
        c.endForm()
        defined.add(form)
    c.saveState()
    c.translate(x, y)
    c.doForm(form)
    c.restoreState()


@lru_cache(maxsize=512)
def qr_drawing(data: str, color: str, size: float) -> Drawing:
    """QR encoding is the most expensive step; copies of the same product reuse the drawing."""
    widget = QrCodeWidget(data, barBorder=0, barFillColor=HexColor(color))
    x0, y0, x1, y1 = widget.getBounds()
    drawing = Drawing(size, size, transform=[size / (x1 - x0), 0, 0, size / (y1 - y0), 0, 0])
    drawing.add(widget)
    return drawing


def _draw_image(c: Canvas, frame: _Frame, e: ImageElement, assets: dict[str, bytes]) -> None:
    if e.asset_id not in assets:
        raise RenderError(f"Image asset '{e.asset_id}' not found")
    w, h = frame.len(e.width), frame.len(e.height)
    c.drawImage(
        ImageReader(BytesIO(assets[e.asset_id])),
        frame.x(e.x),
        frame.y(e.y) - h,
        w,
        h,
        mask="auto",
        preserveAspectRatio=True,
        anchor="c",
    )


def wrap_text(text: str, font: str, size: float, width: float) -> list[str]:
    """Greedy word wrap; words wider than the box are broken by characters."""
    lines: list[str] = []
    for paragraph in text.split("\n"):
        current = ""
        for word in paragraph.split(" "):
            candidate = f"{current} {word}" if current else word
            if stringWidth(candidate, font, size) <= width:
                current = candidate
                continue
            if current:
                lines.append(current)
            current = ""
            for char in word:
                if current and stringWidth(current + char, font, size) > width:
                    lines.append(current)
                    current = ""
                current += char
        lines.append(current)
    return lines


def _ellipsize(line: str, font: str, size: float, width: float) -> str:
    line = line.rstrip()
    while line and stringWidth(line + ELLIPSIS, font, size) > width:
        line = line[:-1].rstrip()
    return line + ELLIPSIS


def _draw_text(c: Canvas, frame: _Frame, e: TextElement, product: dict[str, Any]) -> None:
    font = FONT_BOLD if e.bold else FONT_REGULAR
    width, height = frame.len(e.width), frame.len(e.height)
    leading = e.font_size * e.line_height

    lines = wrap_text(fill(e.text, product), font, e.font_size, width)
    limit = max(1, int(height // leading + 1e-6))
    if e.max_lines is not None:
        limit = min(limit, e.max_lines)
    if len(lines) > limit:
        lines = lines[:limit]
        lines[-1] = _ellipsize(lines[-1], font, e.font_size, width)

    block = leading * len(lines)
    offset = {"top": 0.0, "middle": (height - block) / 2, "bottom": height - block}[e.valign]
    top = frame.y(e.y) - offset
    left = frame.x(e.x)

    c.setFont(font, e.font_size)
    c.setFillColor(HexColor(e.color))
    for index, line in enumerate(lines):
        baseline = top - index * leading - (leading + e.font_size * CAP_HEIGHT) / 2
        if e.align == "center":
            c.drawCentredString(left + width / 2, baseline, line)
        elif e.align == "right":
            c.drawRightString(left + width, baseline, line)
        else:
            c.drawString(left, baseline, line)
