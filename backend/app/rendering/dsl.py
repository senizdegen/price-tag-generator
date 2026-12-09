"""Template DSL: a price tag is a size plus an ordered list of positioned elements.

Coordinates and sizes are in the template's `unit` (mm or cm), origin at the tag's top-left.
`font_size`, `stroke_width` and `dash` are in points. List order is paint order.
"""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, PositiveFloat, model_validator

from app.rendering import placeholders
from app.rendering.units import Unit

Color = Annotated[str, Field(pattern=r"^#[0-9A-Fa-f]{6}$")]
NonNegative = Annotated[float, Field(ge=0)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _Element(_Model):
    id: Annotated[str, Field(min_length=1, max_length=64)]
    x: float
    y: float


class _Boxed(_Element):
    width: PositiveFloat
    height: PositiveFloat


class TextElement(_Boxed):
    type: Literal["text"]
    text: str
    font_size: PositiveFloat = 10
    bold: bool = False
    color: Color = "#000000"
    align: Literal["left", "center", "right"] = "left"
    valign: Literal["top", "middle", "bottom"] = "top"
    max_lines: Annotated[int, Field(ge=1)] | None = None
    line_height: PositiveFloat = 1.2


class RectElement(_Boxed):
    type: Literal["rect"]
    fill: Color | None = None
    stroke: Color | None = None
    stroke_width: NonNegative = 0
    radius: NonNegative = 0
    dash: list[PositiveFloat] | None = None


class EllipseElement(_Boxed):
    type: Literal["ellipse"]
    fill: Color | None = None
    stroke: Color | None = None
    stroke_width: NonNegative = 0


class LineElement(_Element):
    type: Literal["line"]
    x2: float
    y2: float
    stroke: Color = "#000000"
    stroke_width: PositiveFloat = 0.5
    dash: list[PositiveFloat] | None = None


class QrElement(_Element):
    type: Literal["qr"]
    size: PositiveFloat
    data: str = "{qr_data}"
    color: Color = "#000000"
    background: Color | None = None


class ImageElement(_Boxed):
    type: Literal["image"]
    asset_id: Annotated[str, Field(min_length=1)]


Element = Annotated[
    TextElement | RectElement | EllipseElement | LineElement | QrElement | ImageElement,
    Field(discriminator="type"),
]


class Size(_Model):
    width: PositiveFloat
    height: PositiveFloat


class TemplateDefinition(_Model):
    unit: Unit = "mm"
    size: Size
    background: Color | None = None
    elements: list[Element] = Field(default_factory=list)

    @model_validator(mode="after")
    def _unique_ids(self) -> Self:
        seen: set[str] = set()
        for element in self.elements:
            if element.id in seen:
                raise ValueError(f"Duplicate element id '{element.id}'")
            seen.add(element.id)
        return self

    def asset_ids(self) -> set[str]:
        return {e.asset_id for e in self.elements if isinstance(e, ImageElement)}

    def placeholders(self) -> set[str]:
        found: set[str] = set()
        for e in self.elements:
            if isinstance(e, TextElement):
                found |= placeholders.fields(e.text)
            elif isinstance(e, QrElement):
                found |= placeholders.fields(e.data)
        return found


class PageSettings(_Model):
    """A4 sheet layout, in millimetres."""

    margin: Annotated[float, Field(ge=0, le=50)] = 5
    gap: Annotated[float, Field(ge=0, le=50)] = 0
    cut_lines: bool = True
