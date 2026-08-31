from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import ValidationError

from app.biological_state.command import BiologicalMeasurements, BiologicalObservationCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope


class ChirpStackBiologicalAdapter:
    """Maps the historical ChirpStack decoded measurement payload to biology."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "chirpstack"

    def to_biological_observation(self, envelope: RawIoTEnvelope) -> BiologicalObservationCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a ChirpStack envelope")
        payload = envelope.payload
        decoded = payload.get("object")
        device_info = payload.get("deviceInfo")
        device_eui = device_info.get("devEui") if isinstance(device_info, dict) else payload.get("devEui")
        if not isinstance(decoded, dict) or not isinstance(device_eui, str) or not device_eui.strip():
            raise AdapterMappingError("INVALID_BIOLOGICAL_PAYLOAD", "ChirpStack object and deviceInfo.devEui are required")
        source_event_id = payload.get("deduplicationId")
        if not isinstance(source_event_id, str) or not source_event_id.strip():
            raise AdapterMappingError("MISSING_SOURCE_EVENT_ID", "missing ChirpStack deduplicationId")
        observed_at = decoded.get("observed_at") or payload.get("time")
        try:
            return BiologicalObservationCommand(
                device_eui=device_eui.lower(),
                source="chirpstack",
                source_event_id=source_event_id,
                observed_at=observed_at,
                received_at=envelope.ingress_received_at,
                measurements=BiologicalMeasurements(**self._measurements(decoded)),
                correlation_id=envelope.correlation_id,
            )
        except ValidationError as exc:
            raise AdapterMappingError("BIOLOGICAL_MAPPING_FAILED", "ChirpStack biological payload could not be mapped") from exc

    @staticmethod
    def _measurements(decoded: dict[str, Any]) -> dict[str, Any]:
        return {
            "temperature_c": decoded.get("temperature_c"),
            "humidity_pct": decoded.get("humidity_pct"),
            "weight_kg": decoded.get("weight_kg"),
            "gps_lat": decoded.get("gps_lat"),
            "gps_lng": decoded.get("gps_lng"),
            "battery_v": decoded.get("battery_v"),
            "door_open": decoded.get("door_open"),
            "sound_level": decoded.get("sound_level"),
        }
