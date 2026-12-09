import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, LargeBinary, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(200), primary_key=True)
    name: Mapped[str] = mapped_column(String(500))
    currency: Mapped[str] = mapped_column(String(3))
    price_without_tariff: Mapped[int]
    price_with_tariff: Mapped[int]
    installment_monthly_payment: Mapped[int]
    installment_months: Mapped[int]
    tariff_minutes_to_other_networks: Mapped[int]
    tariff_internet_gb: Mapped[int]
    qr_data: Mapped[str] = mapped_column(String(2000))

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Product":
        return cls(
            id=data["id"],
            name=data["name"],
            currency=data["currency"],
            price_without_tariff=data["price_without_tariff"],
            price_with_tariff=data["price_with_tariff"],
            installment_monthly_payment=data["installment"]["monthly_payment"],
            installment_months=data["installment"]["months"],
            tariff_minutes_to_other_networks=data["tariff"]["minutes_to_other_networks"],
            tariff_internet_gb=data["tariff"]["internet_gb"],
            qr_data=data["qr_data"],
        )

    def to_render_dict(self) -> dict[str, Any]:
        """Nested shape of samples/products.json — what template placeholders address."""
        return {
            "id": self.id,
            "name": self.name,
            "currency": self.currency,
            "price_without_tariff": self.price_without_tariff,
            "price_with_tariff": self.price_with_tariff,
            "installment": {
                "monthly_payment": self.installment_monthly_payment,
                "months": self.installment_months,
            },
            "tariff": {
                "minutes_to_other_networks": self.tariff_minutes_to_other_networks,
                "internet_gb": self.tariff_internet_gb,
            },
            "qr_data": self.qr_data,
        }


class Template(Base):
    __tablename__ = "templates"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200), unique=True)
    definition: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Asset(Base):
    __tablename__ = "assets"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    content_type: Mapped[str] = mapped_column(String(50))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(100), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
