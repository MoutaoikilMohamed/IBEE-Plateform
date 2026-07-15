from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.services.ingestion_service import IngestionService


async def process_uplink(
    payload: dict[str, Any],
    session: AsyncSession,
    *,
    transport: str,
) -> dict:
    """Compatibility entry point for the ChirpStack webhook and Kafka consumer.

    The previous implementation decoded and persisted the message directly.
    It now delegates to the modular ingestion pipeline so every transport uses
    the same contract validation, idempotency, quality validation and tracing.
    """

    outcome = await IngestionService().ingest(
        RawIoTEnvelope(source="chirpstack", transport=transport, payload=payload),
        session,
    )
    if outcome.status == "technical_quarantine":
        raise HTTPException(status_code=422, detail=outcome.reason_code)

    return {
        "ok": outcome.status == "accepted",
        "status": outcome.status,
        "measurement_id": outcome.measurement_id,
        "hive_id": outcome.hive_id,
        "reason_code": outcome.reason_code,
    }
