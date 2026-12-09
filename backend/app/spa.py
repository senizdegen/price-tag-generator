"""Serve the built React app from the API process.

Used for single-container deploys (Render's free plan cannot proxy between services privately).
Locally docker compose keeps nginx in front instead, and STATIC_DIR is unset.
"""

from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse

IMMUTABLE = "public, max-age=31536000, immutable"


def mount_spa(app: FastAPI, directory: Path) -> None:
    root = directory.resolve()
    index = root / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str) -> FileResponse:
        # Unknown API paths must stay JSON 404s, not the HTML app.
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
        candidate = (root / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            cache = IMMUTABLE if path.startswith("assets/") else "public, max-age=3600"
            return FileResponse(candidate, headers={"Cache-Control": cache})
        # Client-side route (/templates/…): React Router takes it from here.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
