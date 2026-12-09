from typing import Any

import pytest

from app.rendering.errors import PlaceholderError
from app.rendering.placeholders import fill, format_int, format_money

NBSP = " "


def test_format_money() -> None:
    assert format_money(414990, "KZT") == f"414{NBSP}990{NBSP}₸"
    assert format_money(8001, "KZT") == f"8{NBSP}001{NBSP}₸"
    assert format_money(990, "USD") == f"990{NBSP}USD"


def test_format_int() -> None:
    assert format_int(1234567) == f"1{NBSP}234{NBSP}567"
    assert format_int(12) == "12"


def test_fill_nested(samsung: dict[str, Any]) -> None:
    text = fill("{installment.monthly_payment|int} x {installment.months}", samsung)
    assert text == f"69{NBSP}166 x 6"


def test_fill_money_uses_product_currency(samsung: dict[str, Any]) -> None:
    assert fill("{price_with_tariff|money}", samsung) == f"414{NBSP}996{NBSP}₸"


def test_fill_unknown_field(samsung: dict[str, Any]) -> None:
    with pytest.raises(PlaceholderError) as exc:
        fill("{prise}", samsung)
    assert "prise" in str(exc.value)


def test_fill_unknown_formatter(samsung: dict[str, Any]) -> None:
    with pytest.raises(PlaceholderError) as exc:
        fill("{name|shout}", samsung)
    assert "shout" in str(exc.value)


def test_fill_literal_braces(samsung: dict[str, Any]) -> None:
    assert fill("{{x}}", samsung) == "{x}"


def test_fill_static_text(samsung: dict[str, Any]) -> None:
    assert fill("Тарифсіз", samsung) == "Тарифсіз"
