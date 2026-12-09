import pytest
from pydantic import ValidationError

from app.config import Settings


def test_default_jwt_secret_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(cookie_secure=True)


def test_short_jwt_secret_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(cookie_secure=True, jwt_secret="x" * 20)


def test_strong_jwt_secret_accepted_in_production() -> None:
    assert Settings(cookie_secure=True, jwt_secret="s" * 40).cookie_secure


def test_default_secret_allowed_locally() -> None:
    assert not Settings(cookie_secure=False).cookie_secure
