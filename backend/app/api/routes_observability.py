from __future__ import annotations

from fastapi import APIRouter, Response

from app.observability.metrics import render_metrics


router = APIRouter()


@router.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    """Expose local Prometheus metrics outside the business event flow."""
    return Response(
        content=render_metrics(),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )
