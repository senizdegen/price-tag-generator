from typing import Annotated

import jwt
from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.domain import UserRecord
from app.repositories import Repositories
from app.repositories.postgres import postgres_repositories
from app.security import decode_token

COOKIE_NAME = "access_token"

Session = Annotated[AsyncSession, Depends(get_session)]


async def get_repositories(session: Session) -> Repositories:
    """The one place that picks the storage backend; everything else sees only the interfaces."""
    return postgres_repositories(session)


Repos = Annotated[Repositories, Depends(get_repositories)]


async def current_user(
    repos: Repos,
    access_token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> UserRecord:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    if not access_token:
        raise unauthorized
    try:
        user = await repos.users.get(str(decode_token(access_token)["sub"]))
    except (jwt.InvalidTokenError, KeyError):
        raise unauthorized from None
    if user is None:
        raise unauthorized
    return user


async def require_editor(user: Annotated[UserRecord, Depends(current_user)]) -> UserRecord:
    if user.role != "editor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Editor role required")
    return user


CurrentUser = Annotated[UserRecord, Depends(current_user)]
Editor = Annotated[UserRecord, Depends(require_editor)]
