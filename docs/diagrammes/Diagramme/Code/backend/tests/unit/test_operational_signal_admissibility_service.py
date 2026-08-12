from __future__ import annotations

from datetime import datetime, timezone

from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    OperationalSignal,
    RadioContext,
)
from app.domain.operational_signal_admissibility import OperationalSignalState
from app.services.operational_signal_admissibility_service import (
    OperationalSignalAdmissibilityService,
)


def _command(*, lid_status: str = "OK", lid_value: bool | None = True) -> OperationalObservationCommand:
    observed_at = datetime(2026, 7, 22, 10, 0, tzinfo=timezone.utc)
    return OperationalObservationCommand(
        device_eui="70b3d57ed0061234",
        source="chirpstack",
        source_event_id="uplink-789",
        observed_at=observed_at,
        received_at=observed_at,
        sequence_number=1,
        boot_id="BOOT-42",
        firmware_version="1.0.3",
        signals=[
            OperationalSignal(signal_type="HIVE_AT_REFERENCE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="LID_CLOSED", value=lid_value, acquisition_status=lid_status),
            OperationalSignal(signal_type="MAIN_POWER_PRESENT", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="BACKUP_POWER_AVAILABLE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="INSIDE_GEOFENCE", value=True, acquisition_status="OK"),
        ],
        radio_context=RadioContext(),
        correlation_id="corr-1",
    )


def test_uses_a_boolean_value_when_firmware_declares_signal_ok() -> None:
    result = OperationalSignalAdmissibilityService().evaluate(_command())
    lid = result.results[1]

    assert lid.state is OperationalSignalState.TRUE
    assert lid.admissible is True
    assert lid.reason_code is None


def test_marks_a_faulty_signal_unknown_even_when_a_boolean_value_is_present() -> None:
    result = OperationalSignalAdmissibilityService().evaluate(
        _command(lid_status="FAULT", lid_value=False)
    )
    lid = result.results[1]

    assert lid.state is OperationalSignalState.UNKNOWN
    assert lid.admissible is False
    assert lid.reason_code == "FAULT"


def test_marks_defaulted_signal_unknown() -> None:
    result = OperationalSignalAdmissibilityService().evaluate(
        _command(lid_status="DEFAULTED", lid_value=True)
    )
    lid = result.results[1]

    assert lid.state is OperationalSignalState.UNKNOWN
    assert lid.admissible is False
    assert lid.reason_code == "DEFAULTED"


def test_rejects_ok_signal_without_a_boolean_value() -> None:
    result = OperationalSignalAdmissibilityService().evaluate(
        _command(lid_status="OK", lid_value=None)
    )
    lid = result.results[1]

    assert lid.state is OperationalSignalState.UNKNOWN
    assert lid.admissible is False
    assert lid.reason_code == "SIGNAL_VALUE_MISSING"
    assert result.unavailable_signals == (lid,)
