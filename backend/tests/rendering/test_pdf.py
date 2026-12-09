from typing import Any

import pymupdf
import pytest

from app.rendering.errors import RenderError
from app.rendering.fonts import FONT_FILES
from app.rendering.pdf import render_pdf, render_tag_pdf
from app.rendering.preview import render_page_png, render_tag_png

PAGE = {"margin": 5, "gap": 0, "cut_lines": True}


def tpl(*elements: dict[str, Any], width: float = 60, height: float = 80) -> dict[str, Any]:
    return {"unit": "mm", "size": {"width": width, "height": height}, "elements": list(elements)}


def text_el(text: str, **kw: Any) -> dict[str, Any]:
    base = {"id": "t", "type": "text", "x": 2, "y": 2, "width": 56, "height": 20, "text": text}
    return base | kw


QR = {"id": "qr", "type": "qr", "x": 20, "y": 40, "size": 20}


def page_text(pdf: bytes, page: int = 0) -> str:
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        text: str = doc[page].get_text()
    return text.replace(" ", " ")


def test_render_pdf_pages(samsung: dict[str, Any], airpods: dict[str, Any]) -> None:
    pdf = render_pdf(tpl(text_el("{name}"), QR), [(samsung, 7), (airpods, 3)], PAGE, {})
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        assert doc.page_count == 2
        assert doc[0].rect.width == pytest.approx(595.28, abs=0.1)  # A4 in pt
    assert "Samsung Galaxy S25 FE" in page_text(pdf, 0)
    assert "AirPods" in page_text(pdf, 1)


def test_render_money_text(samsung: dict[str, Any]) -> None:
    pdf = render_tag_pdf(tpl(text_el("{price_with_tariff|money}")), samsung, {})
    assert "414 996 ₸" in page_text(pdf)


def test_kazakh_text(samsung: dict[str, Any]) -> None:
    pdf = render_tag_pdf(tpl(text_el("Барлық бөліп төлеу нұсқалары", font_size=6)), samsung, {})
    assert "Барлық бөліп төлеу нұсқалары" in page_text(pdf)


def test_long_name_truncated(airpods: dict[str, Any]) -> None:
    element = text_el("{name}", width=20, max_lines=2, font_size=9)
    text = page_text(render_tag_pdf(tpl(element), airpods, {}))
    lines = [line for line in text.splitlines() if line.strip()]
    assert len(lines) <= 2
    assert lines[-1].endswith("…")


def test_tag_pdf_has_tag_size(samsung: dict[str, Any]) -> None:
    pdf = render_tag_pdf(tpl(text_el("{name}"), width=4, height=3) | {"unit": "cm"}, samsung, {})
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        assert doc[0].rect.width == pytest.approx(113.39, abs=0.1)  # 40 mm


def test_all_element_types_render(samsung: dict[str, Any], png_asset: bytes) -> None:
    elements = [
        {
            "id": "r",
            "type": "rect",
            "x": 1,
            "y": 1,
            "width": 30,
            "height": 10,
            "fill": "#8A2BE2",
            "stroke": "#000000",
            "stroke_width": 1,
            "radius": 2,
            "dash": [2, 1],
        },
        {
            "id": "e",
            "type": "ellipse",
            "x": 40,
            "y": 60,
            "width": 40,
            "height": 40,
            "fill": "#BBDD44",
        },
        {"id": "l", "type": "line", "x": 0, "y": 30, "x2": 60, "y2": 30},
        {"id": "i", "type": "image", "x": 2, "y": 50, "width": 5, "height": 5, "asset_id": "a"},
        QR | {"color": "#6B2C91"},
        text_el("{name}", align="center", valign="middle", bold=True),
    ]
    pdf = render_tag_pdf(tpl(*elements), samsung, {"a": png_asset})
    assert pdf.startswith(b"%PDF")


def test_missing_asset(samsung: dict[str, Any]) -> None:
    image = {
        "id": "i",
        "type": "image",
        "x": 2,
        "y": 2,
        "width": 5,
        "height": 5,
        "asset_id": "nope",
    }
    with pytest.raises(RenderError, match="nope"):
        render_tag_pdf(tpl(image), samsung, {})


def test_empty_items() -> None:
    with pytest.raises(RenderError):
        render_pdf(tpl(QR), [], PAGE, {})


def test_zero_copies(samsung: dict[str, Any]) -> None:
    with pytest.raises(RenderError):
        render_pdf(tpl(QR), [(samsung, 0)], PAGE, {})


def test_invalid_template_is_render_error(samsung: dict[str, Any]) -> None:
    with pytest.raises(RenderError):
        render_tag_pdf({"unit": "mm", "size": {"width": -1, "height": 5}}, samsung, {})


def test_preview_png(samsung: dict[str, Any]) -> None:
    template = tpl(text_el("{name}"), QR)
    assert render_tag_png(template, samsung, {}).startswith(b"\x89PNG")
    assert render_page_png(template, [(samsung, 2)], PAGE, {}).startswith(b"\x89PNG")
    with pytest.raises(RenderError):
        render_page_png(template, [(samsung, 2)], PAGE, {}, page_number=5)


def test_fonts_cover_glyphs() -> None:
    from reportlab.pdfbase.ttfonts import TTFont

    for path in FONT_FILES.values():
        face = TTFont("probe", str(path)).face
        missing = [c for c in "қңұүөіғһәҚҢҰҮӨІҒҺӘ₸…" if ord(c) not in face.charToGlyph]
        assert missing == []


def test_page_preview_draws_only_requested_page(
    samsung: dict[str, Any], airpods: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    import app.rendering.pdf as pdf_module

    drawn: list[str] = []
    real_draw_tag = pdf_module.draw_tag

    def counting_draw_tag(c: Any, template: Any, product: dict[str, Any], *rest: Any) -> None:
        drawn.append(product["id"])
        real_draw_tag(c, template, product, *rest)

    monkeypatch.setattr(pdf_module, "draw_tag", counting_draw_tag)
    # 60×80 mm → 9 tags per sheet; 500 copies = 56 sheets, but only sheet 2 must be drawn.
    png = render_page_png(tpl(text_el("{name}")), [(samsung, 10), (airpods, 490)], PAGE, {}, page_number=2)
    assert png.startswith(b"\x89PNG")
    assert len(drawn) == 9
    assert drawn[0] == samsung["id"] and drawn[1] == airpods["id"]


def test_page_preview_out_of_range_names_page_count(samsung: dict[str, Any]) -> None:
    with pytest.raises(RenderError, match="has 1"):
        render_page_png(tpl(QR), [(samsung, 2)], PAGE, {}, page_number=3)


def test_identical_qr_codes_are_encoded_once(samsung: dict[str, Any]) -> None:
    from app.rendering.elements import qr_drawing

    qr_drawing.cache_clear()
    render_pdf(tpl(QR), [(samsung, 20)], PAGE, {})
    assert qr_drawing.cache_info().misses == 1


def test_repeated_qr_is_embedded_once(samsung: dict[str, Any]) -> None:
    one = render_pdf(tpl(QR), [(samsung, 1)], PAGE, {})
    many = render_pdf(tpl(QR), [(samsung, 9)], PAGE, {})  # same sheet, same QR 9 times
    assert len(many) < len(one) * 1.5
