from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from app.biological_state.command import BiologicalMeasurements, BiologicalObservationCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope


class TtnBiologicalAdapter:
    """Maps a TTN v3 decoded biological payload to the same canonical command."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "ttn"

    def to_biological_observation(self, envelope: RawIoTEnvelope) -> BiologicalObservationCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a TTN envelope")
        payload = envelope.payload
        uplink = payload.get("uplink_message")
        device_ids = payload.get("end_device_ids")
        if not isinstance(uplink, dict) or not isinstance(device_ids, dict):
            raise AdapterMappingError("INVALID_BIOLOGICAL_PAYLOAD", "TTN uplink_message and end_device_ids are required")
        decoded = uplink.get("decoded_payload")
        device_eui = device_ids.get("dev_eui")
        frame_counter = uplink.get("f_cnt")
        if not isinstance(decoded, dict) or not isinstance(device_eui, str) or not device_eui.strip() or not isinstance(frame_counter, int):
            raise AdapterMappingError("INVALID_BIOLOGICAL_PAYLOAD", "TTN decoded_payload, dev_eui and f_cnt are required")
        try:
            return BiologicalObservationCommand(
                device_eui=device_eui.lower(),
                source="ttn",
                source_event_id=f"{device_eui.lower()}:{frame_counter}",
                observed_at=decoded.get("observed_at") or uplink.get("received_at"),
                received_at=envelope.ingress_received_at,
                measurements=BiologicalMeasurements(
                    temperature_c=decoded.get("temperature_c"),
                    humidity_pct=decoded.get("humidity_pct"),
                    weight_kg=decoded.get("weight_kg"),
                    battery_v=decoded.get("battery_v"),
                    door_open=decoded.get("door_open"),
                    sound_level=decoded.get("sound_level"),
                ),
                correlation_id=envelope.correlation_id,
            )
        except ValidationError as exc:
            raise AdapterMappingError("BIOLOGICAL_MAPPING_FAILED", "TTN biological payload could not be mapped") from exc
