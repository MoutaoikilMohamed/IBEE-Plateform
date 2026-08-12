from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.biological_state.payload_validator import BiologicalPayloadValidator
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.biological_state.chirpstack import (
    ChirpStackBiologicalAdapter,
)
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.models.models import Device, Hive, Measurement
from app.services.operational_ingestion_service import OperationalIngestionService


def _is_biological_payload(payload: dict[str, Any]) -> bool:
    """Recognize the historical measurement contract decoded by ChirpStack."""
    decoded = payload.get("object")
    return isinstance(decoded, dict) and decoded.get("payload_version") == "1.0.0" and any(
        field in decoded for field in ("temperature_c", "humidity_pct", "weight_kg", "sound_level")
    )


async def _persist_biological_uplink(
    envelope: RawIoTEnvelope,
    session: AsyncSession,
) -> dict[str, Any]:
    """Persist a decoded biological observation independently from the TOR pipeline."""
    decoded = envelope.payload.get("object")
    try:
        if not isinstance(decoded, dict):
            raise AdapterMappingError(
                "INVALID_BIOLOGICAL_PAYLOAD",
                "ChirpStack object must contain the decoded biological payload",
            )
        BiologicalPayloadValidator().validate(decoded)
        command = ChirpStackBiologicalAdapter().to_biological_observation(envelope)
    except AdapterMappingError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "reason_code": exc.code,
                "message": str(exc),
                "details": exc.details,
            },
        ) from exc

    device_result = await session.execute(
        select(Device).where(func.lower(Device.dev_eui) == command.device_eui)
    )
    device = device_result.scalars().first()
    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "reason_code": "BIOLOGICAL_DEVICE_NOT_FOUND",
                "message": "No registered device matches the biological observation",
            },
        )
    if device.hive_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "reason_code": "BIOLOGICAL_DEVICE_NOT_ATTACHED",
                "message": "The biological device is not attached to a hive",
            },
        )

    hive = await session.get(Hive, device.hive_id)
    measurements = command.measurements
    measurement = Measurement(
        device_id=device.id,
        apiculteur_id=hive.apiculteur_id if hive else None,
        ts=command.observed_at,
        temperature_c=measurements.temperature_c,
        humidity_pct=measurements.humidity_pct,
        weight_kg=measurements.weight_kg,
        battery_v=measurements.battery_v,
        door_open=measurements.door_open,
        sound_level=(
            int(round(measurements.sound_level))
            if measurements.sound_level is not None
            else None
        ),
    )
    device.status = "active"
    device.last_seen_at = command.received_at
    session.add(measurement)
    await session.commit()
    await session.refresh(measurement)

    return {
        "ok": True,
        "status": "biological_measurement_persisted",
        "measurement_id": measurement.id,
        "hive_id": device.hive_id,
        "source_event_id": command.source_event_id,
        "reason_code": None,
    }


async def process_uplink(
    payload: dict[str, Any],
    session: AsyncSession,
    *,
    transport: str,
) -> dict:
    """Single entry point for ChirpStack webhook and Kafka operational uplinks."""

    normalized_transport = "http_webhook" if transport == "webhook" else transport
    envelope = RawIoTEnvelope(
        source="chirpstack",
        transport=normalized_transport,
        source_event_id=payload.get("deduplicationId"),
        payload=payload,
    )
    if _is_biological_payload(payload):
        return await _persist_biological_uplink(envelope, session)

    outcome = await OperationalIngestionService().ingest(
        envelope,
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
