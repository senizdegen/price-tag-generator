"""Request/response models of the HTTP API (the template DSL lives in app.rendering.dsl)."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.rendering.dsl import PageSettings


class LoginIn(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    username: str
    role: str


class ProductOut(BaseModel):
    id: str
    name: str
    currency: str
    price_without_tariff: int
    price_with_tariff: int
    installment: dict[str, int]
    tariff: dict[str, int]
    qr_data: str


class TemplateIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=200)]
    definition: dict[str, Any]


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    definition: dict[str, Any]
    updated_at: datetime


class AssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    content_type: str


class PrintItem(BaseModel):
    product_id: str
    copies: Annotated[int, Field(ge=1, le=1000)] = 1


class PrintRequest(BaseModel):
    template_id: uuid.UUID
    items: Annotated[list[PrintItem], Field(min_length=1)]
    page: PageSettings = Field(default_factory=PageSettings)


class PagePreviewRequest(PrintRequest):
    page_number: Annotated[int, Field(ge=1)] = 1
    dpi: Annotated[int, Field(ge=36, le=200)] = 100


class TagPreviewRequest(BaseModel):
    """Preview one tag from a saved template or from an unsaved draft (the editor)."""

    template_id: uuid.UUID | None = None
    template: dict[str, Any] | None = None
    product_id: str
    dpi: Annotated[int, Field(ge=72, le=300)] = 150

    @model_validator(mode="after")
    def _exactly_one_source(self) -> Self:
        if (self.template_id is None) == (self.template is None):
            raise ValueError("Pass exactly one of template_id or template")
        return self
