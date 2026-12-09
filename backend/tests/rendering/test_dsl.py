from typing import Any

import pytest
from pydantic import ValidationError

from app.rendering.dsl import TemplateDefinition


def all_types_template() -> dict[str, Any]:
    return {
        "unit": "mm",
        "size": {"width": 60, "height": 80},
        "background": "#FFFFFF",
        "elements": [
            {
                "id": "t",
                "type": "text",
                "x": 2,
                "y": 2,
                "width": 56,
                "height": 10,
                "text": "{name}",
                "font_size": 9,
            },
            {
                "id": "r",
                "type": "rect",
                "x": 0,
                "y": 0,
                "width": 10,
                "height": 5,
                "fill": "#8A2BE2",
                "radius": 1,
            },
            {
                "id": "e",
                "type": "ellipse",
                "x": 1,
                "y": 1,
                "width": 5,
                "height": 5,
                "fill": "#6B2C91",
            },
            {"id": "l", "type": "line", "x": 0, "y": 30, "x2": 60, "y2": 30},
            {"id": "q", "type": "qr", "x": 30, "y": 40, "size": 20},
            {
                "id": "i",
                "type": "image",
                "x": 1,
                "y": 1,
                "width": 4,
                "height": 4,
                "asset_id": "icon-phone",
            },
        ],
    }


def test_dsl_parses_all_types() -> None:
    tpl = TemplateDefinition.model_validate(all_types_template())
    assert [e.type for e in tpl.elements] == ["text", "rect", "ellipse", "line", "qr", "image"]
    assert tpl.asset_ids() == {"icon-phone"}


def test_dsl_placeholders() -> None:
    tpl = TemplateDefinition.model_validate(all_types_template())
    assert tpl.placeholders() == {"name", "qr_data"}


@pytest.mark.parametrize(
    "mutate",
    [
        lambda t: t["elements"].append({"id": "s", "type": "star", "x": 0, "y": 0}),
        lambda t: t["elements"][0].update(width=-1),
        lambda t: t["elements"][1].update(fill="red"),
        lambda t: t["elements"][1].update(id="t"),
        lambda t: t.update(unit="inch"),
        lambda t: t["size"].update(height=0),
    ],
    ids=["unknown-type", "negative-width", "bad-color", "duplicate-id", "bad-unit", "zero-size"],
)
def test_dsl_rejects_invalid(mutate: Any) -> None:
    data = all_types_template()
    mutate(data)
    with pytest.raises(ValidationError):
        TemplateDefinition.model_validate(data)
