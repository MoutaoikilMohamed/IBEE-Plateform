from app.api.routes_simulations import (
    SimulationRequest,
    _biological_chirpstack_event_from_request,
    _biological_payload_from_request,
    _payload_from_request,
)
from app.biological_state.payload_validator import BiologicalPayloadValidator
from app.infrastructure.iot.adapters.simulator_operational import SimulatorOperationalAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.operational_payload_validator import OperationalPayloadValidator


def test_operational_simulation_builds_the_canonical_tor_snapshot():
    request = SimulationRequest.model_validate({
        "source": "SIMULATOR",
        "transport": "HTTP",
        "simulationType": "OPERATIONAL",
        "mode": "PREDEFINED_SCENARIO",
        "target": {"hiveId": "1", "deviceId": "70b3d57ed0064a12"},
        "scenarioId": "BATTERY_CRITICAL",
        "event": {
            "eventType": "OPERATIONAL_SNAPSHOT",
            "observedAt": "2026-07-28T10:00:00Z",
            "sequenceId": 72,
            "correlationId": "simulation-test-72",
        },
        "measurements": {"rssi": -87, "snr": 7},
        "states": {
            "HIVE_AT_REFERENCE": True,
            "LID_CLOSED": True,
            "MAIN_POWER_PRESENT": False,
            "BACKUP_POWER_AVAILABLE": False,
            "INSIDE_GEOFENCE": True,
            "doorSensorOnline": True,
        },
        "metadata": {"lidOpenDurationMinutes": 0},
    })

    payload = _payload_from_request(request)
    OperationalPayloadValidator().validate(payload["object"])
    command = SimulatorOperationalAdapter().to_operational_observation(
        RawIoTEnvelope(
            source="internal_simulator",
            transport="internal_call",
            source_event_id="simulation-test-72",
            correlation_id="simulation-test-72",
            payload=payload,
        )
    )

    assert command.source == "internal_simulator"
    assert command.device_eui == "70b3d57ed0064a12"
    assert command.sequence_number == 72
    assert {signal.signal_type for signal in command.signals} == {
        "HIVE_AT_REFERENCE",
        "LID_CLOSED",
        "MAIN_POWER_PRESENT",
        "BACKUP_POWER_AVAILABLE",
        "INSIDE_GEOFENCE",
    }


def test_biological_simulation_builds_the_separate_historical_contract():
    request = SimulationRequest.model_validate({
        "source": "SIMULATOR",
        "transport": "HTTP",
        "simulationType": "BIOLOGICAL",
        "mode": "PREDEFINED_SCENARIO",
        "target": {"hiveId": "1", "deviceId": "70b3d57ed0064a12"},
        "scenarioId": "BIOLOGICAL_LOW_BATTERY",
        "event": {
            "eventType": "BIOLOGICAL_MEASUREMENT",
            "observedAt": "2026-07-28T10:00:00Z",
            "sequenceId": 73,
            "correlationId": "simulation-bio-73",
        },
        "measurements": {
            "temperatureCelsius": 34.2,
            "relativeHumidity": 62,
            "weightKg": 41.8,
            "batteryVoltage": 2.9,
            "doorOpen": False,
            "soundLevelDb": 45,
        },
        "states": {},
        "metadata": {},
    })

    payload = _biological_payload_from_request(request)
    BiologicalPayloadValidator().validate(payload)

    assert payload["battery_v"] == 2.9
    assert payload["door_open"] is False
    assert "sensors" not in payload

    source_event = _biological_chirpstack_event_from_request(request, payload)
    assert source_event["deduplicationId"] == "simulation-bio-73"
    assert source_event["deviceInfo"]["devEui"] == "70b3d57ed0064a12"
    assert source_event["object"] == payload
    assert source_event["regionConfigId"] == "eu868"
