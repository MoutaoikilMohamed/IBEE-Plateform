from __future__ import annotations

from datetime import datetime, timezone
from math import isfinite
from uuid import uuid4
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.biological_state.payload_validator import BiologicalPayloadValidator
from app.core.settings import settings
from app.db.engine import AsyncSessionLocal
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.biological_state.chirpstack import ChirpStackBiologicalAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.models.models import Device, Hive, Measurement
from app.services.operational_ingestion_service import OperationalIngestionService


def _coordinate(value: Any, minimum: float, maximum: float) -> float | None:
    return _measurement_number(value, minimum=minimum, maximum=maximum)


def _measurement_number(
    value: Any,
    *,
    minimum: float | None = None,
    maximum: float | None = None,
) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not isfinite(number):
        return None
    if minimum is not None and number < minimum:
        return None
    if maximum is not None and number > maximum:
        return None
    return number


def _door_value(value: Any) -> bool | None:
    if isinstance(value, bool):
        return value
    if value in (0, "0", "closed", "CLOSED", "fermée", "FERMÉE"):
        return False
    if value in (1, "1", "open", "OPEN", "ouverte", "OUVERTE"):
        return True
    return None


def _chirpstack_coordinates(payload: dict[str, Any], decoded: dict[str, Any]) -> tuple[float | None, float | None]:
    """Prefer validated hive GPS coordinates, then ChirpStack receiver location."""
    if decoded.get("gpsValid") is True:
        latitude = _coordinate(decoded.get("latitude"), -90, 90)
        longitude = _coordinate(decoded.get("longitude"), -180, 180)
        if latitude is not None and longitude is not None:
            return latitude, longitude

    latitude = _coordinate(decoded.get("gps_lat"), -90, 90)
    longitude = _coordinate(decoded.get("gps_lng"), -180, 180)
    if latitude is not None and longitude is not None:
        return latitude, longitude

    rx_info = payload.get("rxInfo")
    if not isinstance(rx_info, list):
        return None, None
    for receiver in rx_info:
        location = receiver.get("location") if isinstance(receiver, dict) else None
        if not isinstance(location, dict):
            continue
        latitude = _coordinate(location.get("latitude"), -90, 90)
        longitude = _coordinate(location.get("longitude"), -180, 180)
        if latitude is not None and longitude is not None:
            return latitude, longitude
    return None, None


def _normalize_biological_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Map the exact ChirpStack decoder object to the local measurement contract."""
    decoded = payload.get("object")
    if not isinstance(decoded, dict):
        return {}
    latitude, longitude = _chirpstack_coordinates(payload, decoded)
    return {
        "payload_version": "1.0.0",
        "temperature_c": _measurement_number(decoded.get("temperature_c", decoded.get("temperature"))),
        "humidity_pct": _measurement_number(decoded.get("humidity_pct", decoded.get("humidity")), minimum=0, maximum=100),
        "weight_kg": _measurement_number(decoded.get("weight_kg", decoded.get("weightKg")), minimum=0),
        "gps_lat": latitude,
        "gps_lng": longitude,
        "battery_v": _measurement_number(decoded.get("battery_v"), minimum=0),
        "door_open": _door_value(decoded.get("door_open") if decoded.get("door_open") is not None else decoded.get("door")),
        "sound_level": _measurement_number(decoded.get("sound_level", decoded.get("micAnalog")), minimum=0),
    }


def _is_biological_payload(payload: dict[str, Any]) -> bool:
    """Accept every decoded ChirpStack object for tolerant biological display."""
    return isinstance(payload.get("object"), dict)


def _operational_projection_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Build only operational fields evidenced by the ChirpStack payload."""
    decoded = payload.get("object") or {}
    observed_at = payload.get("time") or datetime.now(timezone.utc).isoformat()
    door_value = decoded.get("door")
    lid_closed = bool(door_value == 0) if door_value is not None else None
    unknown = {
        "value": None,
        "acquisition_status": "UNKNOWN",
        "diagnostic_code": "NOT_PROVIDED_BY_CHIRPSTACK_PAYLOAD",
    }
    return {
        "payload_version": "1.0.0",
        "boot_id": f"chirpstack-{payload.get('deviceInfo', {}).get('devEui', 'unknown')}",
        "sample_sequence": int(payload.get("fCnt") or 0),
        "firmware_version": "chirpstack-decoded-payload",
        "observed_at": observed_at,
        "sensors": [
            {"signal_type": "HIVE_AT_REFERENCE", **unknown},
            {"signal_type": "LID_CLOSED", "value": lid_closed, "acquisition_status": "OK" if lid_closed is not None else "UNKNOWN", "diagnostic_code": None if lid_closed is not None else "NOT_PROVIDED_BY_CHIRPSTACK_PAYLOAD"},
            {"signal_type": "MAIN_POWER_PRESENT", **unknown},
            {"signal_type": "BACKUP_POWER_AVAILABLE", **unknown},
            {"signal_type": "INSIDE_GEOFENCE", **unknown},
        ],
    }


async def _persist_biological_uplink(envelope: RawIoTEnvelope, session: AsyncSession) -> dict[str, Any]:
    """Persist measurements and update the operational Twin for this device."""
    decoded = _normalize_biological_payload(envelope.payload)
    incoming_device_info = envelope.payload.get("deviceInfo")
    device_info = incoming_device_info.copy() if isinstance(incoming_device_info, dict) else {}
    device_info.setdefault("devEui", settings.biological_fallback_device_eui)
    source_event_id = envelope.source_event_id or f"tolerant:{device_info['devEui']}:{envelope.envelope_id}"
    normalized_envelope = RawIoTEnvelope(
        source=envelope.source,
        transport=envelope.transport,
        source_event_id=source_event_id,
        payload={
            **envelope.payload,
            "deduplicationId": source_event_id,
            "deviceInfo": device_info,
            "object": decoded,
        },
        ingress_received_at=envelope.ingress_received_at,
        correlation_id=envelope.correlation_id,
    )
    try:
        BiologicalPayloadValidator().validate(decoded)
        command = ChirpStackBiologicalAdapter().to_biological_observation(normalized_envelope)
    except AdapterMappingError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail={
            "reason_code": exc.code, "message": str(exc), "details": exc.details,
        }) from exc

    source_device_eui = command.device_eui
    target_device_eui = settings.biological_fallback_device_eui
    device_result = await session.execute(
        select(Device).where(func.lower(Device.dev_eui) == target_device_eui)
    )
    device = device_result.scalars().first()
    if device is None:
        raise HTTPException(status_code=404, detail={
            "reason_code": "BIOLOGICAL_FALLBACK_DEVICE_NOT_FOUND",
            "message": "The configured biological fallback device is not registered",
        })
    if device.hive_id is None:
        raise HTTPException(status_code=422, detail={"reason_code": "BIOLOGICAL_DEVICE_NOT_ATTACHED", "message": "The biological device is not attached to a hive"})

    hive = await session.get(Hive, device.hive_id)
    measurements = command.measurements
    measurement = Measurement(
        device_id=device.id,
        apiculteur_id=hive.apiculteur_id if hive else None,
        ts=command.observed_at,
        temperature_c=measurements.temperature_c,
        humidity_pct=measurements.humidity_pct,
        weight_kg=measurements.weight_kg,
        gps_lat=measurements.gps_lat,
        gps_lng=measurements.gps_lng,
        battery_v=measurements.battery_v,
        door_open=measurements.door_open,
        sound_level=int(round(measurements.sound_level)) if measurements.sound_level is not None else None,
    )
    device.status = "active"
    device.last_seen_at = command.received_at
    session.add(measurement)
    await session.commit()
    await session.refresh(measurement)
    measurement_id = measurement.id
    hive_id = device.hive_id
    persisted_measurement = {
        "temperature_c": measurement.temperature_c,
        "humidity_pct": measurement.humidity_pct,
        "weight_kg": measurement.weight_kg,
        "gps_lat": measurement.gps_lat,
        "gps_lng": measurement.gps_lng,
        "battery_v": measurement.battery_v,
        "sound_level": measurement.sound_level,
        "door_open": measurement.door_open,
    }
    await session.rollback()

    if not settings.biological_operational_projection_enabled:
        return {
            "ok": True,
            "status": "biological_persisted",
            "measurement_id": measurement_id,
            "measurement": persisted_measurement,
            "source_device_eui": source_device_eui,
            "target_device_eui": target_device_eui,
            "twin_id": None,
            "hive_id": hive_id,
            "source_event_id": command.source_event_id,
            "reason_code": None,
        }

    operational_envelope = RawIoTEnvelope(
        source=envelope.source,
        transport=envelope.transport,
        source_event_id=envelope.source_event_id,
        payload={
            **envelope.payload,
            "deviceInfo": {**device_info, "devEui": target_device_eui},
            "deduplicationId": f"{command.source_event_id}:projection:{uuid4()}",
            "object": _operational_projection_payload(envelope.payload),
        },
        ingress_received_at=envelope.ingress_received_at,
        correlation_id=envelope.correlation_id,
    )
    async with AsyncSessionLocal() as projection_session:
        operational_outcome = await OperationalIngestionService().ingest(
            operational_envelope, projection_session, skip_idempotency=True, skip_temporal=True
        )

    return {
        "ok": operational_outcome.status == "projected",
        "status": operational_outcome.status,
        "measurement_id": measurement_id,
        "measurement": persisted_measurement,
        "source_device_eui": source_device_eui,
        "target_device_eui": target_device_eui,
        "twin_id": operational_outcome.twin_id,
        "hive_id": operational_outcome.hive_id or hive_id,
        "source_event_id": command.source_event_id,
        "reason_code": operational_outcome.reason_code,
    }


async def process_uplink(payload: dict[str, Any], session: AsyncSession, *, transport: str) -> dict:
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

    outcome = await OperationalIngestionService().ingest(envelope, session)
    return {
        "ok": outcome.status == "projected",
        "status": outcome.status,
        "twin_id": outcome.twin_id,
        "hive_id": outcome.hive_id,
        "source_event_id": outcome.source_event_id,
        "reason_code": outcome.reason_code,
    }
