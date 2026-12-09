import json
import uuid
from pathlib import PurePath

from fastapi import APIRouter, HTTPException, Response, UploadFile, status
from fastapi.responses import JSONResponse

from app.deps import CurrentUser, Editor, Repos
from app.schemas import TemplateIn, TemplateOut
from app.services import templates as service

router = APIRouter(prefix="/api/templates", tags=["templates"])

MAX_IMPORT_BYTES = 1_000_000
MAX_NAME_LENGTH = 200


@router.get("")
async def list_templates(repos: Repos, _: CurrentUser) -> list[TemplateOut]:
    return [TemplateOut.model_validate(t) for t in await repos.templates.all()]


@router.get("/{template_id}")
async def get_template(template_id: uuid.UUID, repos: Repos, _: CurrentUser) -> TemplateOut:
    return TemplateOut.model_validate(await service.get_template(repos, template_id))


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_template(body: TemplateIn, repos: Repos, _: Editor) -> TemplateOut:
    return TemplateOut.model_validate(await service.create_template(repos, body.name, body.definition))


@router.put("/{template_id}")
async def update_template(template_id: uuid.UUID, body: TemplateIn, repos: Repos, _: Editor) -> TemplateOut:
    return TemplateOut.model_validate(
        await service.update_template(repos, template_id, body.name, body.definition)
    )


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(template_id: uuid.UUID, repos: Repos, _: Editor) -> None:
    await service.delete_template(repos, template_id)


@router.post("/import", status_code=status.HTTP_201_CREATED)
async def import_template(file: UploadFile, repos: Repos, _: Editor) -> TemplateOut:
    """Upload a template JSON file: the DSL plus an optional "name" (defaults to the file name)."""
    raw = await file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Template file is too large")
    try:
        data = json.loads(raw)
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "File is not valid JSON") from None
    if not isinstance(data, dict):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Template must be a JSON object")
    name = str(data.pop("name", None) or PurePath(file.filename or "template").stem)
    if len(name) > MAX_NAME_LENGTH:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Template name is longer than {MAX_NAME_LENGTH} characters",
        )
    return TemplateOut.model_validate(await service.create_template(repos, name, data))


@router.get("/{template_id}/export")
async def export_template(template_id: uuid.UUID, repos: Repos, _: CurrentUser) -> Response:
    template = await service.get_template(repos, template_id)
    return JSONResponse(
        {"name": template.name, **template.definition},
        headers={"Content-Disposition": f'attachment; filename="template-{template.id}.json"'},
    )
