from __future__ import annotations

from datetime import datetime
from typing import Any

from app.core.payload_v1 import decode_payload_v1_from_base64
from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError, SourceAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class ChirpStackAdapter(SourceAdapter):
    """Maps ChirpStack v4 uplinks into the platform canonical contract."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "chirpstack"

    def to_measurement_command(self, envelope: RawIoTEnvelope) -> MeasurementCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a ChirpStack envelope")

        payload = envelope.payload
        device_eui = payload.get("deviceInfo", {}).get("devEui") or payload.get("devEui")
        if not isinstance(device_eui, str) or not device_eui.strip():
            raise AdapterMappingError("MISSING_DEVICE_ID", "missing deviceInfo.devEui")

        observed_at = self._parse_timestamp(payload.get("time"), envelope.received_at)
        values = self._extract_sensor_values(payload)
        rx_info = self._first_rx_info(payload.get("rxInfo"))

        try:
            return MeasurementCommand(
                device_eui=device_eui.lower(),
                source="chirpstack",
                observed_at=observed_at,
                received_at=envelope.received_at,
                correlation_id=envelope.correlation_id,
                source_event_id=payload.get("deduplicationId"),
                rssi=rx_info.get("rssi"),
                snr=rx_info.get("snr"),
                **values,
            )
        except ValueError as exc:
            raise AdapterMappingError("MAPPING_FAILED", str(exc)) from exc

    @staticmethod
    def _parse_timestamp(value: Any, fallback: datetime) -> datetime:
        if value is None:
            return fallback
        if not isinstance(value, str):
            raise AdapterMappingError("INVALID_TIMESTAMP", "uplink time must be an ISO-8601 string")
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise AdapterMappingError("INVALID_TIMESTAMP", "uplink time is not readable") from exc

    def _extract_sensor_values(self, payload: dict[str, Any]) -> dict[str, Any]:
        source_object = payload.get("object")
        if source_object is not None:
            if not isinstance(source_object, dict):
                raise AdapterMappingError("INVALID_OBJECT", "object must be a JSON object")
            return self._normalise_object(source_object)

        data_b64 = payload.get("data")
        if not isinstance(data_b64, str) or not data_b64:
            raise AdapterMappingError("NO_SENSOR_PAYLOAD", "missing both object and data fields")

        try:
            decoded = decode_payload_v1_from_base64(data_b64)
        except Exception as exc:
            raise AdapterMappingError("DECODE_FAILED", f"payload decode error: {exc}") from exc

        return {
            "temperature_c": decoded.temperature_c,
            "humidity_pct": decoded.humidity_pct,
            "sound_level": decoded.sound_level,
            "door_open": decoded.door_open,
            "gps_lat": decoded.gps_lat,
            "gps_lng": decoded.gps_lng,
            "battery_v": decoded.battery_v,
        }

    @staticmethod
    def _normalise_object(value: dict[str, Any]) -> dict[str, Any]:
        sound_level = value.get("sound_level")
        if sound_level is None and value.get("micAnalog") is not None:
            sound_level = round(float(value["micAnalog"]) / 4095 * 100)

        door_open = value.get("door_open")
        if door_open is None and value.get("door") is not None:
            door_open = str(value["door"]).upper() == "OUVERTE"

        return {
            "temperature_c": value.get("temperature_c", value.get("temperature")),
            "humidity_pct": value.get("humidity_pct", value.get("humidity")),
            "sound_level": sound_level,
            "door_open": door_open,
            "weight_kg": value.get("weight_kg", value.get("weightKg")),
            "gps_lat": value.get("gps_lat", value.get("latitude")),
            "gps_lng": value.get("gps_lng", value.get("longitude")),
            "battery_v": value.get("battery_v"),
        }

    @staticmethod
    def _first_rx_info(value: Any) -> dict[str, Any]:
        return value[0] if isinstance(value, list) and value and isinstance(value[0], dict) else {}
