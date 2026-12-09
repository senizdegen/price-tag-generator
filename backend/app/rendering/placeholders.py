"""`{path.to.field|formatter}` substitution over a product dict.

`{{` and `}}` produce literal braces. Unknown fields or formatters raise PlaceholderError,
so a typo in a template is reported instead of silently printing an empty price.
"""

import re
from collections.abc import Callable
from typing import Any

from app.rendering.errors import PlaceholderError

NBSP = " "  # no-break space keeps "414 990 ₸" on one line
_TOKEN = re.compile(r"\{\{|\}\}|\{([^{}]*)\}")


def format_int(value: Any) -> str:
    return f"{int(value):,}".replace(",", NBSP)


def format_money(value: Any, currency: str) -> str:
    symbol = "₸" if currency == "KZT" else currency
    return f"{format_int(value)}{NBSP}{symbol}"


def _formatters(product: dict[str, Any]) -> dict[str, Callable[[Any], str]]:
    currency = str(product.get("currency", ""))
    return {
        "int": format_int,
        "money": lambda v: format_money(v, currency),
        "upper": lambda v: str(v).upper(),
    }


def _resolve(product: dict[str, Any], path: str) -> Any:
    value: Any = product
    for part in path.split("."):
        if not isinstance(value, dict) or part not in value:
            raise PlaceholderError(f"Unknown product field '{path}'")
        value = value[part]
    return value


def _split(expr: str) -> tuple[str, str | None]:
    path, _, formatter = expr.partition("|")
    path = path.strip()
    if not path:
        raise PlaceholderError("Empty placeholder '{}'")
    return path, formatter.strip() or None


def fields(template: str) -> set[str]:
    """Field paths referenced by a template string."""
    return {_split(m.group(1))[0] for m in _TOKEN.finditer(template) if m.group(1) is not None}


def fill(template: str, product: dict[str, Any]) -> str:
    formatters = _formatters(product)

    def replace(match: re.Match[str]) -> str:
        token = match.group(0)
        if token == "{{":
            return "{"
        if token == "}}":
            return "}"
        path, formatter = _split(match.group(1))
        value = _resolve(product, path)
        if formatter is None:
            return "" if value is None else str(value)
        if formatter not in formatters:
            raise PlaceholderError(
                f"Unknown formatter '{formatter}' (available: {', '.join(sorted(formatters))})"
            )
        try:
            return formatters[formatter](value)
        except (TypeError, ValueError) as exc:
            raise PlaceholderError(f"Cannot format '{path}' as {formatter}") from exc

    return _TOKEN.sub(replace, template)
