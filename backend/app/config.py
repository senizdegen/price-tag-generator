from functools import lru_cache
from pathlib import Path
from typing import Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _default_products_json() -> Path:
    # In Docker the file is copied next to the app; locally it lives in the repo's samples/.
    for candidate in (
        BACKEND_DIR / "samples" / "products.json",
        BACKEND_DIR.parent / "samples" / "products.json",
    ):
        if candidate.exists():
            return candidate
    return BACKEND_DIR / "samples" / "products.json"


DEV_JWT_SECRET = "dev-secret-change-me-please-32-bytes-min"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/pricetags"
    jwt_secret: str = DEV_JWT_SECRET
    jwt_ttl_minutes: int = 720
    cookie_secure: bool = False

    admin_username: str = "admin"
    admin_password: str = "admin"
    viewer_username: str = "viewer"
    viewer_password: str = "viewer"

    render_workers: int = 2
    products_json: Path = _default_products_json()
    seed_dir: Path = BACKEND_DIR / "seed_data"
    # Built frontend to serve from the API (single-container deploys); None when nginx serves it.
    static_dir: Path | None = None

    @field_validator("database_url")
    @classmethod
    def _asyncpg_driver(cls, value: str) -> str:
        # Railway and most hosts hand out postgres:// or postgresql:// URLs.
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+asyncpg://" + value[len(prefix) :]
        return value

    @model_validator(mode="after")
    def _strong_secret_in_production(self) -> Self:
        # COOKIE_SECURE=true means we are behind HTTPS, i.e. deployed: never run with the dev key,
        # otherwise anyone could mint an editor token.
        if self.cookie_secure and (self.jwt_secret == DEV_JWT_SECRET or len(self.jwt_secret) < 32):
            raise ValueError("Set JWT_SECRET to a random string of at least 32 characters")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
