import json
from typing import Any

import pytest

from app.config import get_settings


@pytest.fixture(scope="session")
def products() -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = json.loads(
        get_settings().products_json.read_text(encoding="utf-8")
    )
    return data


@pytest.fixture(scope="session")
def samsung(products: list[dict[str, Any]]) -> dict[str, Any]:
    return products[0]


@pytest.fixture(scope="session")
def airpods(products: list[dict[str, Any]]) -> dict[str, Any]:
    return products[2]
