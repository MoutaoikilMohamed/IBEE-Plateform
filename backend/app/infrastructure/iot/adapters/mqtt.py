from __future__ import annotations

from datetime import datetime
from typing import Any

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError, SourceAdapter
from app.infrastructure.iot.adapters.chirpstack import ChirpStackAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class MqttAdapter(SourceAdapter):
    """Maps a custom MQTT JSON payload into the canonical measurement contract.

    ChirpStack messages received *through* MQTT should still be handled by
    ChirpStackAdapter, because their payload contract remains ChirpStack's.
    """

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "mqtt"

    def to_measurement_command(self, envelope: RawIoTEnvelope) -> MeasurementCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a custom MQTT envelope")

        payload = envelope.payload
        device_eui = payload.get("device_eui") or payload.get("dev_eui") or payload.get("deviceId")
        if not isinstance(device_eui, str) or not device_eui.strip():
            raise AdapterMappingError("MISSING_DEVICE_ID", "missing MQTT device identifier")

        observed_at = self._parse_timestamp(payload.get("observed_at") or payload.get("timestamp"), envelope.received_at)
        sensor_data = payload.get("measurements", payload)
        if not isinstance(sensor_data, dict):
            raise AdapterMappingError("INVALID_PAYLOAD_STRUCTURE", "measurements must be a JSON object")

        try:
            return MeasurementCommand(
                device_eui=device_eui.lower(),
                source="mqtt",
                observed_at=observed_at,
                received_at=envelope.received_at,
                correlation_id=envelope.correlation_id,
                source_event_id=payload.get("message_id"),
                **ChirpStackAdapter._normalise_object(sensor_data),
            )
        except ValueError as exc:
            raise AdapterMappingError("MAPPING_FAILED", str(exc)) from exc

    @staticmethod
    def _parse_timestamp(value: Any, fallback: datetime) -> datetime:
        if value is None:
            return fallback
        if not isinstance(value, str):
            raise AdapterMappingError("INVALID_TIMESTAMP", "timestamp must be an ISO-8601 string")
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise AdapterMappingError("INVALID_TIMESTAMP", "timestamp is not readable") from exc
