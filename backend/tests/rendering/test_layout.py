import pytest

from app.rendering.dsl import PageSettings
from app.rendering.errors import LayoutError
from app.rendering.layout import Slot, grid, slots


def test_grid_basic() -> None:
    assert grid(60, 80, PageSettings()) == (3, 3)
    assert grid(100, 80, PageSettings()) == (2, 3)


def test_grid_respects_gap_and_margin() -> None:
    # 210 - 2*10 = 190; (190 + 5) / (60 + 5) = 3
    assert grid(60, 80, PageSettings(margin=10, gap=5)) == (3, 3)
    assert grid(100, 80, PageSettings(margin=10, gap=5)) == (1, 3)


def test_grid_too_large() -> None:
    with pytest.raises(LayoutError) as exc:
        grid(250, 100, PageSettings())
    assert "A4" in str(exc.value)


def test_slots_paging() -> None:
    result = slots(10, 60, 80, PageSettings())
    assert len(result) == 10
    assert result[0] == Slot(0, 5, 5)
    assert result[1].x_mm == 65
    assert result[3] == Slot(0, 5, 85)
    assert result[8].page == 0
    assert result[9] == Slot(1, 5, 5)
