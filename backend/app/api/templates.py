import json
import uuid
from pathlib import PurePath
from typing import Any

from fastapi import APIRouter, HTTPException, Response, UploadFile, status
from fastapi.responses import JSONResponse
from sqlalchemy import exists, select

from app.deps import CurrentUser, Editor, Session
from app.models import Template
from app.schemas import TemplateIn, TemplateOut
from app.services.templates import validate_definition

router = APIRouter(prefix="/api/templates", tags=["templates"])

MAX_IMPORT_BYTES = 1_000_000


async def _get(session: Session, template_id: uuid.UUID) -> Template:
    template = await session.get(Template, template_id)
    if template is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Template {template_id} not found")
    return template


async def _ensure_unique_name(session: Session, name: str, exclude: uuid.UUID | None = None) -> None:
    query = exists().where(Template.name == name)
    if exclude is not None:
        query = query.where(Template.id != exclude)
    if await session.scalar(select(query)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Template '{name}' already exists")


async def _create(session: Session, name: str, definition: dict[str, Any]) -> Template:
    await _ensure_unique_name(session, name)
    template = Template(name=name, definition=await validate_definition(session, definition))
    session.add(template)
    await session.commit()
    await session.refresh(template)
    return template


@router.get("")
async def list_templates(session: Session, _: CurrentUser) -> list[TemplateOut]:
    rows = (await session.scalars(select(Template).order_by(Template.name))).all()
    return [TemplateOut.model_validate(t) for t in rows]


@router.get("/{template_id}")
async def get_template(template_id: uuid.UUID, session: Session, _: CurrentUser) -> TemplateOut:
    return TemplateOut.model_validate(await _get(session, template_id))


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_template(body: TemplateIn, session: Session, _: Editor) -> TemplateOut:
    return TemplateOut.model_validate(await _create(session, body.name, body.definition))


@router.put("/{template_id}")
async def update_template(
    template_id: uuid.UUID, body: TemplateIn, session: Session, _: Editor
) -> TemplateOut:
    template = await _get(session, template_id)
    await _ensure_unique_name(session, body.name, exclude=template_id)
    template.definition = await validate_definition(session, body.definition)
    template.name = body.name
    await session.commit()
    await session.refresh(template)
    return TemplateOut.model_validate(template)


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(template_id: uuid.UUID, session: Session, _: Editor) -> None:
    await session.delete(await _get(session, template_id))
    await session.commit()


@router.post("/import", status_code=status.HTTP_201_CREATED)
async def import_template(file: UploadFile, session: Session, _: Editor) -> TemplateOut:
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
    return TemplateOut.model_validate(await _create(session, name, data))


@router.get("/{template_id}/export")
async def export_template(template_id: uuid.UUID, session: Session, _: CurrentUser) -> Response:
    template = await _get(session, template_id)
    return JSONResponse(
        {"name": template.name, **template.definition},
        headers={"Content-Disposition": f'attachment; filename="template-{template.id}.json"'},
    )
