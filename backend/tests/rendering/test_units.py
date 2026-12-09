import pytest

from app.rendering.units import mm_to_pt, to_pt


def test_to_pt() -> None:
    assert to_pt(10, "mm") == pytest.approx(28.3465, rel=1e-3)
    assert to_pt(1, "cm") == to_pt(10, "mm")
    assert mm_to_pt(25.4) == pytest.approx(72)
