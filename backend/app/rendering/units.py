from typing import Literal

Unit = Literal["mm", "cm"]

MM_PER_UNIT: dict[str, float] = {"mm": 1.0, "cm": 10.0}
PT_PER_MM = 72 / 25.4


def mm_to_pt(value: float) -> float:
    return value * PT_PER_MM


def to_mm(value: float, unit: Unit) -> float:
    return value * MM_PER_UNIT[unit]


def to_pt(value: float, unit: Unit) -> float:
    return mm_to_pt(to_mm(value, unit))
