from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    RadioContext,
)
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope


class TtnOperationalAdapter:
    """Translates a validated TTN v3 operational uplink into the canonical command."""

    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        return envelope.source == "ttn"

    def to_operational_observation(
        self,
        envelope: RawIoTEnvelope,
    ) -> OperationalObservationCommand:
        if not self.can_handle(envelope):
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected a TTN envelope")

        payload = envelope.payload
        uplink = payload.get("uplink_message")
        device_ids = payload.get("end_device_ids")
        if not isinstance(uplink, dict) or not isinstance(device_ids, dict):
            raise AdapterMappingError(
                "INVALID_OPERATIONAL_PAYLOAD",
                "TTN uplink_message and end_device_ids must be JSON objects",
            )

        decoded_payload = uplink.get("decoded_payload")
        device_eui = device_ids.get("dev_eui")
        if not isinstance(decoded_payload, dict) or not isinstance(device_eui, str) or not device_eui.strip():
            raise AdapterMappingError(
                "INVALID_OPERATIONAL_PAYLOAD",
                "TTN decoded_payload and end_device_ids.dev_eui are required",
            )

        try:
            return OperationalObservationCommand(
                device_eui=device_eui.lower(),
                source="ttn",
                source_event_id=self._source_event_id(decoded_payload, uplink),
                observed_at=decoded_payload["observed_at"],
                broker_enqueued_at=envelope.broker_enqueued_at,
                received_at=envelope.ingress_received_at,
                sequence_number=decoded_payload["sample_sequence"],
                boot_id=decoded_payload["boot_id"],
                firmware_version=decoded_payload["firmware_version"],
                signals=decoded_payload["sensors"],
                radio_context=self._radio_context(uplink.get("rx_metadata")),
                correlation_id=envelope.correlation_id,
            )
        except (KeyError, TypeError, ValidationError) as exc:
            raise AdapterMappingError(
                "OPERATIONAL_MAPPING_FAILED",
                "validated TTN payload could not be mapped to OperationalObservationCommand",
            ) from exc

    @staticmethod
    def _source_event_id(decoded_payload: dict[str, Any], uplink: dict[str, Any]) -> str:
        frame_counter = uplink.get("f_cnt")
        boot_id = decoded_payload.get("boot_id")
        if isinstance(frame_counter, int) and isinstance(boot_id, str) and boot_id.strip():
            return f"{boot_id}:{frame_counter}"
        raise AdapterMappingError(
            "MISSING_SOURCE_EVENT_ID",
            "TTN requires boot_id and uplink_message.f_cnt to derive source_event_id",
        )

    @staticmethod
    def _radio_context(value: Any) -> RadioContext:
        first_gateway = value[0] if isinstance(value, list) and value else {}
        if not isinstance(first_gateway, dict):
            first_gateway = {}
        gateway_ids = first_gateway.get("gateway_ids")
        gateway_id = gateway_ids.get("gateway_id") if isinstance(gateway_ids, dict) else None
        return RadioContext(
            rssi=first_gateway.get("rssi"),
            snr=first_gateway.get("snr"),
            gateway_id=gateway_id,
        )
