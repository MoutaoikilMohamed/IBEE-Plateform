from __future__ import annotations

from pydantic import ValidationError

from app.domain.operational_observation_command import OperationalObservationCommand, RadioContext
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope


class SimulatorOperationalAdapter:
    """Maps a simulation envelope to the same canonical observation as a real uplink.

    The adapter is intentionally isolated: it constructs a command for policy
    evaluation but never writes a production Twin or an operational history.
    """

    def to_operational_observation(self, envelope: RawIoTEnvelope) -> OperationalObservationCommand:
        if envelope.source != "internal_simulator":
            raise AdapterMappingError("UNSUPPORTED_SOURCE", "expected an internal simulator envelope")

        payload = envelope.payload
        decoded = payload.get("object")
        device_info = payload.get("deviceInfo")
        if not isinstance(decoded, dict) or not isinstance(device_info, dict):
            raise AdapterMappingError("INVALID_OPERATIONAL_PAYLOAD", "simulation payload is incomplete")
        try:
            return OperationalObservationCommand(
                device_eui=str(device_info["devEui"]),
                source="internal_simulator",
                source_event_id=str(payload["deduplicationId"]),
                observed_at=decoded["observed_at"],
                broker_enqueued_at=envelope.broker_enqueued_at,
                received_at=envelope.ingress_received_at,
                sequence_number=decoded["sample_sequence"],
                boot_id=decoded["boot_id"],
                firmware_version=decoded["firmware_version"],
                signals=decoded["sensors"],
                radio_context=RadioContext(
                    rssi=envelope.metadata.get("rssi"),
                    snr=envelope.metadata.get("snr"),
                ),
                correlation_id=envelope.correlation_id,
            )
        except (KeyError, TypeError, ValidationError) as exc:
            raise AdapterMappingError(
                "OPERATIONAL_MAPPING_FAILED",
                "simulation payload could not be mapped to OperationalObservationCommand",
            ) from exc
