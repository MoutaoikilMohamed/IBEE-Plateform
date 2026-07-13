from __future__ import annotations

from datetime import datetime
from typing import Any

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError, SourceAdapter
from app.infrastructure.iot.adapters.chirpstack import ChirpStackAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class SimulatorAdapter(SourceAdapter):
    """Maps simulator messages that already use normalized sensor names."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "simulator"

    def to_measurement_command(self, envelope: RawIoTEnvelope) -> MeasurementCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a simulator envelope")

        payload = envelope.payload
        device_eui = payload.get("device_eui") or payload.get("dev_eui") or payload.get("devEui")
        if not isinstance(device_eui, str) or not device_eui.strip():
            raise AdapterMappingError("MISSING_DEVICE_ID", "missing simulator device_eui")

        observed_at = self._parse_timestamp(payload.get("observed_at") or payload.get("time"), envelope.received_at)
        sensor_data = payload.get("measurements", payload)
        if not isinstance(sensor_data, dict):
            raise AdapterMappingError("INVALID_PAYLOAD_STRUCTURE", "measurements must be a JSON object")

        try:
            return MeasurementCommand(
                device_eui=device_eui.lower(),
                source="simulator",
                observed_at=observed_at,
                received_at=envelope.received_at,
                correlation_id=envelope.correlation_id,
                source_event_id=payload.get("event_id"),
                **ChirpStackAdapter._normalise_object(sensor_data),
            )
        except ValueError as exc:
            raise AdapterMappingError("MAPPING_FAILED", str(exc)) from exc

    @staticmethod
    def _parse_timestamp(value: Any, fallback: datetime) -> datetime:
        if value is None:
            return fallback
        if not isinstance(value, str):
            raise AdapterMappingError("INVALID_TIMESTAMP", "observed_at must be an ISO-8601 string")
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise AdapterMappingError("INVALID_TIMESTAMP", "observed_at is not readable") from exc
