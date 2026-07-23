from __future__ import annotations

from datetime import timedelta

from app.domain.operational_decision import (
    EnergyState,
    LidState,
    OperationalDecisionPolicy,
    OperationalSeverity,
    PositionState,
)
from app.domain.operational_observation_command import AcquisitionStatus, OperationalSignalType
from app.domain.operational_signal_admissibility import (
    OperationalSignalAdmissibilityEvaluation,
    OperationalSignalState,
    SignalAdmissibilityResult,
)
from app.services.operational_decision_policy import OperationalDecisionPolicyService


def _signal(
    signal_type: OperationalSignalType,
    state: OperationalSignalState,
    *,
    admissible: bool = True,
) -> SignalAdmissibilityResult:
    return SignalAdmissibilityResult(
        signal_type=signal_type,
        raw_value={OperationalSignalState.TRUE: True, OperationalSignalState.FALSE: False}.get(state),
        acquisition_status="OK" if admissible else "FAULT",
        state=state,
        admissible=admissible,
        reason_code=None if admissible else "FAULT",
    )


def _evaluation(*signals: SignalAdmissibilityResult) -> OperationalSignalAdmissibilityEvaluation:
    return OperationalSignalAdmissibilityEvaluation(results=signals)


def _normal_inputs() -> OperationalSignalAdmissibilityEvaluation:
    return _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.TRUE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.TRUE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.TRUE),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.TRUE),
        _signal("LID_CLOSED", OperationalSignalState.TRUE),
    )


def test_returns_normal_when_each_local_table_is_normal() -> None:
    outcome = OperationalDecisionPolicyService().evaluate(
        _normal_inputs(), OperationalDecisionPolicy()
    )

    assert outcome.energy.state is EnergyState.MAIN_WITH_BACKUP
    assert outcome.position.state is PositionState.AT_REFERENCE
    assert outcome.lid.state is LidState.CLOSED_NORMAL
    assert outcome.global_severity is OperationalSeverity.NORMAL


def test_energy_table_marks_total_power_loss_critical() -> None:
    inputs = _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.FALSE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.FALSE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.TRUE),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.TRUE),
        _signal("LID_CLOSED", OperationalSignalState.TRUE),
    )

    outcome = OperationalDecisionPolicyService().evaluate(inputs, OperationalDecisionPolicy())

    assert outcome.energy.state is EnergyState.NO_POWER
    assert outcome.global_severity is OperationalSeverity.CRITICAL


def test_position_table_marks_hive_outside_allowed_area_critical() -> None:
    inputs = _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.TRUE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.TRUE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.FALSE),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.FALSE),
        _signal("LID_CLOSED", OperationalSignalState.TRUE),
    )

    outcome = OperationalDecisionPolicyService().evaluate(inputs, OperationalDecisionPolicy())

    assert outcome.position.state is PositionState.OUTSIDE_ALLOWED_AREA
    assert outcome.global_severity is OperationalSeverity.CRITICAL


def test_lid_table_uses_duration_to_mark_a_long_opening_critical() -> None:
    inputs = _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.TRUE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.TRUE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.TRUE),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.TRUE),
        _signal("LID_CLOSED", OperationalSignalState.FALSE),
    )

    outcome = OperationalDecisionPolicyService().evaluate(
        inputs,
        OperationalDecisionPolicy(),
        lid_open_duration=timedelta(minutes=11),
    )

    assert outcome.lid.state is LidState.OPEN_CRITICAL
    assert outcome.global_severity is OperationalSeverity.CRITICAL


def test_global_decision_keeps_the_highest_local_severity() -> None:
    inputs = _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.TRUE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.FALSE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.FALSE),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.TRUE),
        _signal("LID_CLOSED", OperationalSignalState.TRUE),
    )

    outcome = OperationalDecisionPolicyService().evaluate(inputs, OperationalDecisionPolicy())

    assert outcome.energy.severity is OperationalSeverity.DEGRADED
    assert outcome.position.severity is OperationalSeverity.WARNING
    assert outcome.global_severity is OperationalSeverity.WARNING


def test_unknown_critical_position_signal_is_critical() -> None:
    inputs = _evaluation(
        _signal("MAIN_POWER_PRESENT", OperationalSignalState.TRUE),
        _signal("BACKUP_POWER_AVAILABLE", OperationalSignalState.TRUE),
        _signal("HIVE_AT_REFERENCE", OperationalSignalState.UNKNOWN, admissible=False),
        _signal("INSIDE_GEOFENCE", OperationalSignalState.TRUE),
        _signal("LID_CLOSED", OperationalSignalState.TRUE),
    )

    outcome = OperationalDecisionPolicyService().evaluate(inputs, OperationalDecisionPolicy())

    assert outcome.position.state is PositionState.POSITION_UNKNOWN
    assert outcome.global_severity is OperationalSeverity.CRITICAL
