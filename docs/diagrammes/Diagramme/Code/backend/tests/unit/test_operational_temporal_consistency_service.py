from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    OperationalSignal,
    RadioContext,
)
from app.domain.operational_temporal import (
    LastReliableOperationalEvent,
    OperationalTemporalDecision,
    OperationalTemporalPolicy,
)
from app.services.operational_temporal_consistency_service import (
    OperationalTemporalConsistencyService,
)


BASE_TIME = datetime(2026, 7, 22, 10, 0, tzinfo=timezone.utc)


def _command(**overrides: object) -> OperationalObservationCommand:
    values: dict[str, object] = {
        "device_eui": "70b3d57ed0061234",
        "source": "chirpstack",
        "source_event_id": "uplink-789",
        "observed_at": BASE_TIME,
        "broker_enqueued_at": BASE_TIME + timedelta(seconds=10),
        "received_at": BASE_TIME + timedelta(seconds=15),
        "sequence_number": 732,
        "boot_id": "BOOT-42",
        "firmware_version": "1.0.3",
        "signals": [
            OperationalSignal(signal_type="HIVE_AT_REFERENCE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="LID_CLOSED", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="MAIN_POWER_PRESENT", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="BACKUP_POWER_AVAILABLE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="INSIDE_GEOFENCE", value=True, acquisition_status="OK"),
        ],
        "radio_context": RadioContext(),
        "correlation_id": "correlation-1",
    }
    values.update(overrides)
    return OperationalObservationCommand(**values)


def _last_event(**overrides: object) -> LastReliableOperationalEvent:
    values: dict[str, object] = {
        "boot_id": "BOOT-42",
        "sequence_number": 731,
        "observed_at": BASE_TIME - timedelta(minutes=1),
    }
    values.update(overrides)
    return LastReliableOperationalEvent(**values)


def test_accepts_the_next_sequence_of_the_same_boot() -> None:
    result = OperationalTemporalConsistencyService().evaluate(
        _command(), _last_event(), OperationalTemporalPolicy()
    )

    assert result.decision is OperationalTemporalDecision.TEMPORALLY_ACCEPTED


def test_keeps_an_out_of_order_sequence_as_history_only() -> None:
    result = OperationalTemporalConsistencyService().evaluate(
        _command(sequence_number=730), _last_event(), OperationalTemporalPolicy()
    )

    assert result.decision is OperationalTemporalDecision.LATE_HISTORICAL_ONLY
    assert result.reason_code == "OUT_OF_ORDER_SEQUENCE"


def test_accepts_a_new_boot_with_a_recent_observation() -> None:
    result = OperationalTemporalConsistencyService().evaluate(
        _command(boot_id="BOOT-43", sequence_number=0),
        _last_event(),
        OperationalTemporalPolicy(),
    )

    assert result.decision is OperationalTemporalDecision.TEMPORALLY_ACCEPTED
    assert result.warnings == ("BOOT_CHANGED",)


def test_quarantines_an_observation_from_the_future() -> None:
    result = OperationalTemporalConsistencyService().evaluate(
        _command(observed_at=BASE_TIME + timedelta(minutes=5)),
        None,
        OperationalTemporalPolicy(),
    )

    assert result.decision is OperationalTemporalDecision.TEMPORAL_QUARANTINE
    assert result.reason_code == "OBSERVATION_IN_FUTURE"


def test_keeps_a_stale_observation_without_twin_projection() -> None:
    result = OperationalTemporalConsistencyService().evaluate(
        _command(received_at=BASE_TIME + timedelta(minutes=20)),
        None,
        OperationalTemporalPolicy(),
    )

    assert result.decision is OperationalTemporalDecision.LATE_HISTORICAL_ONLY
    assert result.reason_code == "OBSERVATION_TOO_OLD_FOR_PROJECTION"
