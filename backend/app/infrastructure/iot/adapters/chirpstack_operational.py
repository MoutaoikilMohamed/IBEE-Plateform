from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    RadioContext,
)
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope


class ChirpStackOperationalAdapter:
    """Translates a validated ChirpStack operational snapshot into the canonical command."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "chirpstack"

    def to_operational_observation(
        self,
        envelope: RawIoTEnvelope,
    ) -> OperationalObservationCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a ChirpStack envelope")

        payload = envelope.payload
        decoded_payload = payload.get("object")
        if not isinstance(decoded_payload, dict):
            raise AdapterMappingError(
                "INVALID_OPERATIONAL_PAYLOAD",
                "ChirpStack decoded payload must be a JSON object",
            )

        device_eui = self._device_eui(payload)
        try:
            return OperationalObservationCommand(
                device_eui=device_eui.lower(),
                source="chirpstack",
                source_event_id=self._source_event_id(payload),
                observed_at=decoded_payload["observed_at"],
                broker_enqueued_at=envelope.broker_enqueued_at,
                received_at=envelope.ingress_received_at,
                sequence_number=decoded_payload["sample_sequence"],
                boot_id=decoded_payload["boot_id"],
                firmware_version=decoded_payload["firmware_version"],
                signals=decoded_payload["sensors"],
                radio_context=self._radio_context(payload.get("rxInfo")),
                correlation_id=envelope.correlation_id,
            )
        except (KeyError, TypeError, ValidationError) as exc:
            raise AdapterMappingError(
                "OPERATIONAL_MAPPING_FAILED",
                "validated ChirpStack payload could not be mapped to OperationalObservationCommand",
            ) from exc

    @staticmethod
    def _device_eui(payload: dict[str, Any]) -> str:
        device_info = payload.get("deviceInfo")
        value = device_info.get("devEui") if isinstance(device_info, dict) else None
        if value is None:
            value = payload.get("devEui")
        if not isinstance(value, str) or not value.strip():
            raise AdapterMappingError("MISSING_DEVICE_ID", "missing deviceInfo.devEui")
        return value

    @staticmethod
    def _source_event_id(payload: dict[str, Any]) -> str:
        value = payload.get("deduplicationId")
        if not isinstance(value, str) or not value.strip():
            raise AdapterMappingError("MISSING_SOURCE_EVENT_ID", "missing deduplicationId")
        return value.strip()

    @staticmethod
    def _radio_context(value: Any) -> RadioContext:
        first_gateway = value[0] if isinstance(value, list) and value else {}
        if not isinstance(first_gateway, dict):
            first_gateway = {}
        return RadioContext(
            rssi=first_gateway.get("rssi"),
            snr=first_gateway.get("snr"),
            gateway_id=first_gateway.get("gatewayId"),
        )
