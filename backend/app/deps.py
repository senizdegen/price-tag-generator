from typing import Annotated

import jwt
from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import User
from app.security import decode_token

COOKIE_NAME = "access_token"

Session = Annotated[AsyncSession, Depends(get_session)]


async def current_user(
    session: Session,
    access_token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> User:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    if not access_token:
        raise unauthorized
    try:
        payload = decode_token(access_token)
        user = await session.get(User, int(payload["sub"]))
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise unauthorized from None
    if user is None:
        raise unauthorized
    return user


async def require_editor(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != "editor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Editor role required")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
Editor = Annotated[User, Depends(require_editor)]
