import re
import uuid
from pathlib import PurePath

from fastapi import APIRouter, HTTPException, Response, UploadFile, status
from sqlalchemy import select

from app.deps import CurrentUser, Editor, Session
from app.models import Asset
from app.schemas import AssetOut

router = APIRouter(prefix="/api/assets", tags=["assets"])

MAX_ASSET_BYTES = 2_000_000
_SIGNATURES = {b"\x89PNG\r\n\x1a\n": "image/png", b"\xff\xd8\xff": "image/jpeg"}


def _sniff(data: bytes) -> str | None:
    return next((mime for sig, mime in _SIGNATURES.items() if data.startswith(sig)), None)


def _slug(filename: str) -> str:
    stem = re.sub(r"[^a-z0-9]+", "-", PurePath(filename).stem.lower()).strip("-")[:40]
    return f"{stem or 'asset'}-{uuid.uuid4().hex[:6]}"


@router.get("")
async def list_assets(session: Session, _: CurrentUser) -> list[AssetOut]:
    rows = (await session.scalars(select(Asset).order_by(Asset.name))).all()
    return [AssetOut.model_validate(a) for a in rows]


@router.get("/{asset_id}")
async def get_asset(asset_id: str, session: Session, _: CurrentUser) -> Response:
    asset = await session.get(Asset, asset_id)
    if asset is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Asset '{asset_id}' not found")
    return Response(
        asset.data,
        media_type=asset.content_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_asset(file: UploadFile, session: Session, _: Editor) -> AssetOut:
    """PNG or JPEG, up to 2 MB. The type is checked by file signature, not by extension."""
    data = await file.read(MAX_ASSET_BYTES + 1)
    if len(data) > MAX_ASSET_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Image is larger than 2 MB")
    content_type = _sniff(data)
    if content_type is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only PNG and JPEG are supported")
    filename = file.filename or "asset"
    asset = Asset(id=_slug(filename), name=filename, content_type=content_type, data=data)
    session.add(asset)
    await session.commit()
    return AssetOut.model_validate(asset)
