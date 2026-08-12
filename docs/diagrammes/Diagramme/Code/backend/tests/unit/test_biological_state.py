from dataclasses import replace
from datetime import datetime, timezone

import pytest

from app.biological_state.payload_validator import BiologicalPayloadValidator
from app.biological_state.policy import (
    BiologicalDecisionPolicyService,
    BiologicalSeverity,
    policy_from_thresholds,
)
from app.core.thresholds import GLOBAL_DEFAULTS
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.biological_state import (
    ChirpStackBiologicalAdapter,
    TtnBiologicalAdapter,
)
from app.infrastructure.iot.contracts import RawIoTEnvelope


OBSERVED_AT = "2026-07-29T10:42:19Z"


def _biological_payload(**overrides):
    payload = {
        "payload_version": "1.0.0",
        "temperature_c": 34.2,
        "humidity_pct": 62,
        "weight_kg": 41.8,
        "battery_v": 3.9,
        "door_open": False,
        "sound_level": 45,
    }
    payload.update(overrides)
    return payload


def test_chirpstack_biological_adapter_maps_the_legacy_measurements():
    decoded = _biological_payload(temperature_c=41.0)
    BiologicalPayloadValidator().validate(decoded)
    envelope = RawIoTEnvelope(
        source="chirpstack",
        transport="http_webhook",
        source_event_id="uplink-001",
        correlation_id="correlation-001",
        ingress_received_at=datetime(2026, 7, 29, 10, 42, 20, tzinfo=timezone.utc),
        payload={
            "deduplicationId": "uplink-001",
            "deviceInfo": {"devEui": "70B3D57ED0064A12"},
            "time": OBSERVED_AT,
            "object": decoded,
        },
    )

    command = ChirpStackBiologicalAdapter().to_biological_observation(envelope)

    assert command.device_eui == "70b3d57ed0064a12"
    assert command.measurements.temperature_c == 41.0
    assert command.measurements.weight_kg == 41.8
    assert command.source_event_id == "uplink-001"


def test_ttn_biological_adapter_derives_a_source_event_identifier():
    decoded = _biological_payload()
    envelope = RawIoTEnvelope(
        source="ttn",
        transport="mqtt",
        source_event_id="70b3d57ed0064a12:18",
        correlation_id="correlation-ttn",
        payload={
            "end_device_ids": {"dev_eui": "70B3D57ED0064A12"},
            "uplink_message": {
                "f_cnt": 18,
                "received_at": OBSERVED_AT,
                "decoded_payload": decoded,
            },
        },
    )

    command = TtnBiologicalAdapter().to_biological_observation(envelope)

    assert command.source_event_id == "70b3d57ed0064a12:18"
    assert command.measurements.humidity_pct == 62


def test_biological_policy_is_isolated_and_reports_a_critical_temperature():
    envelope = RawIoTEnvelope(
        source="chirpstack",
        transport="http_webhook",
        source_event_id="uplink-critical",
        correlation_id="correlation-critical",
        payload={
            "deduplicationId": "uplink-critical",
            "deviceInfo": {"devEui": "70B3D57ED0064A12"},
            "time": OBSERVED_AT,
            "object": _biological_payload(temperature_c=42.0),
        },
    )
    command = ChirpStackBiologicalAdapter().to_biological_observation(envelope)

    outcome = BiologicalDecisionPolicyService().evaluate(command)

    assert outcome.global_severity is BiologicalSeverity.CRITICAL
    assert "TEMPERATURE_OUTSIDE_CRITICAL_RANGE" in outcome.primary_reasons
    assert outcome.policy_version == "biological-laboratory-policy-v1"


def test_active_profile_thresholds_reclassify_a_biological_reading():
    envelope = RawIoTEnvelope(
        source="chirpstack",
        transport="http_webhook",
        source_event_id="uplink-profile",
        correlation_id="correlation-profile",
        payload={
            "deduplicationId": "uplink-profile",
            "deviceInfo": {"devEui": "70B3D57ED0064A12"},
            "time": OBSERVED_AT,
            "object": _biological_payload(temperature_c=36.0),
        },
    )
    command = ChirpStackBiologicalAdapter().to_biological_observation(envelope)
    thresholds = replace(
        GLOBAL_DEFAULTS,
        temp_normal_max=30.0,
        temp_warning_max=35.0,
        temp_degraded_max=40.0,
    )

    outcome = BiologicalDecisionPolicyService().evaluate(
        command,
        policy_from_thresholds(thresholds, version="biological-profile-42"),
    )

    assert outcome.temperature.severity is BiologicalSeverity.DEGRADED
    assert outcome.policy_version == "biological-profile-42"


def test_biological_schema_rejects_an_unknown_field():
    payload = _biological_payload(unexpected=True)

    with pytest.raises(AdapterMappingError) as error:
        BiologicalPayloadValidator().validate(payload)

    assert error.value.code == "INVALID_BIOLOGICAL_PAYLOAD"
