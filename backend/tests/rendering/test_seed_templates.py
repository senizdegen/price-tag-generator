import json
from pathlib import Path
from typing import Any

import pytest

from app.config import get_settings
from app.rendering.dsl import TemplateDefinition
from app.rendering.pdf import render_pdf, render_tag_pdf

SEED = get_settings().seed_dir
TEMPLATE_FILES = sorted((SEED / "templates").glob("*.json"))


def load(path: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    data.pop("name")
    return data


@pytest.fixture(scope="module")
def assets() -> dict[str, bytes]:
    return {p.stem: p.read_bytes() for p in (SEED / "assets").glob("*.png")}


def test_three_sample_templates_exist() -> None:
    assert [p.stem for p in TEMPLATE_FILES] == ["installment", "mini-qr", "promo"]


@pytest.mark.parametrize("path", TEMPLATE_FILES, ids=lambda p: p.stem)
def test_seed_template_renders_every_product(
    path: Path, products: list[dict[str, Any]], assets: dict[str, bytes]
) -> None:
    definition = load(path)
    assert TemplateDefinition.model_validate(definition).asset_ids() <= assets.keys()
    for product in products:
        assert render_tag_pdf(definition, product, assets).startswith(b"%PDF")
    assert render_pdf(definition, [(p, 2) for p in products], {}, assets).startswith(b"%PDF")
