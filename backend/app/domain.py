"""Storage-independent records the services work with. Repositories map their own rows or
documents to these, so nothing above the repository layer knows which database is in use."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

# A product in the shape of samples/products.json (nested "installment" and "tariff").
ProductData = dict[str, Any]


@dataclass(frozen=True)
class TemplateRecord:
    id: uuid.UUID
    name: str
    definition: dict[str, Any]
    updated_at: datetime


@dataclass(frozen=True)
class AssetInfo:
    id: str
    name: str
    content_type: str


@dataclass(frozen=True)
class UserRecord:
    id: str  # opaque: an integer in Postgres, an ObjectId in MongoDB
    username: str
    password_hash: str
    role: str
