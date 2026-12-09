from fastapi import APIRouter, Response

from app.deps import CurrentUser, Session
from app.schemas import PagePreviewRequest, PrintRequest, TagPreviewRequest
from app.services import render

router = APIRouter(prefix="/api/render", tags=["render"])

PAGE_COUNT_HEADER = "X-Page-Count"


@router.post("/pdf", response_class=Response)
async def render_pdf(body: PrintRequest, session: Session, _: CurrentUser) -> Response:
    """Printable A4 PDF: every product × copies, laid out in a grid, flowing onto more sheets."""
    pdf, pages = await render.render_pdf(session, body)
    return Response(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="price-tags.pdf"',
            PAGE_COUNT_HEADER: str(pages),
        },
    )


@router.post("/page-preview", response_class=Response)
async def page_preview(body: PagePreviewRequest, session: Session, _: CurrentUser) -> Response:
    """PNG of one A4 sheet of the print job — preview without downloading the PDF."""
    png, pages = await render.preview_page(session, body)
    return Response(png, media_type="image/png", headers={PAGE_COUNT_HEADER: str(pages)})


@router.post("/preview", response_class=Response)
async def tag_preview(body: TagPreviewRequest, session: Session, _: CurrentUser) -> Response:
    """PNG of a single tag, from a saved template or an unsaved draft (used by the editor)."""
    return Response(await render.preview_tag(session, body), media_type="image/png")
