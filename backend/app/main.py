from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.api import assets, auth, products, render, templates
from app.config import get_settings
from app.executor import shutdown_pool, start_pool
from app.rendering.errors import RenderError


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    start_pool(get_settings().render_workers)
    yield
    shutdown_pool()


app = FastAPI(
    title="Price Tag Generator",
    description="Price tags from JSON templates → printable A4 PDF.",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

for module in (auth, products, templates, assets, render):
    app.include_router(module.router)


@app.exception_handler(RenderError)
async def render_error_handler(_: Request, exc: RenderError) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=status.HTTP_422_UNPROCESSABLE_CONTENT)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
