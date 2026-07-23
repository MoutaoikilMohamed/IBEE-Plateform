from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.services.operational_ingestion_service import OperationalIngestionService


async def process_uplink(
    payload: dict[str, Any],
    session: AsyncSession,
    *,
    transport: str,
) -> dict:
    """Single entry point for ChirpStack webhook and Kafka operational uplinks."""

    normalized_transport = "http_webhook" if transport == "webhook" else transport
    outcome = await OperationalIngestionService().ingest(
        RawIoTEnvelope(
            source="chirpstack",
            transport=normalized_transport,
            source_event_id=payload.get("deduplicationId"),
            payload=payload,
        ),
        session,
    )

    return {
        "ok": outcome.status == "projected",
        "status": outcome.status,
        "twin_id": outcome.twin_id,
        "hive_id": outcome.hive_id,
        "source_event_id": outcome.source_event_id,
        "reason_code": outcome.reason_code,
    }
