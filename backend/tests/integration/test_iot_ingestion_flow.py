from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.adapter_registry import SourceAdapterRegistry
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.chirpstack import ChirpStackAdapter
from app.infrastructure.iot.adapters.mqtt import MqttAdapter
from app.infrastructure.iot.adapters.simulator import SimulatorAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.source_contract_validator import SourceContractValidator


@pytest.fixture
def adapter_registry() -> SourceAdapterRegistry:
    return SourceAdapterRegistry(
        [ChirpStackAdapter(), MqttAdapter(), SimulatorAdapter()]
    )


def test_chirpstack_uplink_reaches_the_canonical_measurement_command(
    adapter_registry: SourceAdapterRegistry,
) -> None:
    envelope = RawIoTEnvelope(
        source="chirpstack",
        received_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
        correlation_id="integration-chirpstack-1",
        payload={
            "deviceInfo": {"devEui": "70B3D57ED0061234"},
            "deduplicationId": "uplink-789",
            "time": "2026-07-13T09:59:58Z",
            "rxInfo": [{"rssi": -87, "snr": 6.5}],
            "object": {
                "temperature": 27.4,
                "humidity": 61.2,
                "weightKg": 20.1,
            },
        },
    )

    validated_envelope = SourceContractValidator().validate(envelope)
    command = adapter_registry.to_measurement_command(validated_envelope)

    assert isinstance(command, MeasurementCommand)
    assert command.device_eui == "70b3d57ed0061234"
    assert command.source == "chirpstack"
    assert command.source_event_id == "uplink-789"
    assert command.temperature_c == 27.4
    assert command.humidity_pct == 61.2
    assert command.weight_kg == 20.1
    assert command.rssi == -87
    assert command.snr == 6.5


def test_invalid_source_contract_stops_before_adapter_selection(
    adapter_registry: SourceAdapterRegistry,
) -> None:
    envelope = RawIoTEnvelope(
        source="chirpstack",
        payload={"object": {"temperature": 27.4}},
    )

    with pytest.raises(AdapterMappingError) as error:
        validated_envelope = SourceContractValidator().validate(envelope)
        adapter_registry.to_measurement_command(validated_envelope)

    assert error.value.code == "INVALID_PAYLOAD_TECHNICAL_STRUCTURE"
