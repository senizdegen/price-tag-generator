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


@pytest.fixture(scope="session")
def png_asset() -> bytes:
    from io import BytesIO

    from PIL import Image

    buffer = BytesIO()
    Image.new("RGBA", (16, 16), (138, 43, 226, 255)).save(buffer, format="PNG")
    return buffer.getvalue()
