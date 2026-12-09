import re
import uuid
from pathlib import PurePath

from fastapi import APIRouter, HTTPException, Response, UploadFile, status

from app.deps import CurrentUser, Editor, Repos
from app.domain import AssetInfo
from app.errors import NotFoundError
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
async def list_assets(repos: Repos, _: CurrentUser) -> list[AssetOut]:
    return [AssetOut.model_validate(a) for a in await repos.assets.all()]


@router.get("/{asset_id}")
async def get_asset(asset_id: str, repos: Repos, _: CurrentUser) -> Response:
    found = await repos.assets.get(asset_id)
    if found is None:
        raise NotFoundError(f"Asset '{asset_id}' not found")
    info, data = found
    return Response(
        data,
        media_type=info.content_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_asset(file: UploadFile, repos: Repos, _: Editor) -> AssetOut:
    """PNG or JPEG, up to 2 MB. The type is checked by file signature, not by extension."""
    data = await file.read(MAX_ASSET_BYTES + 1)
    if len(data) > MAX_ASSET_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Image is larger than 2 MB")
    content_type = _sniff(data)
    if content_type is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only PNG and JPEG are supported")
    filename = file.filename or "asset"
    info = AssetInfo(id=_slug(filename), name=filename, content_type=content_type)
    await repos.assets.add(info, data)
    return AssetOut.model_validate(info)
