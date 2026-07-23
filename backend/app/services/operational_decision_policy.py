from __future__ import annotations
from __future__ import annotations

from datetime import timedelta

from app.domain.operational_decision import (
    EnergyState,
    LidState,
    LocalOperationalDecision,
    OperationalDecisionOutcome,
    OperationalDecisionPolicy,
    OperationalSeverity,
    PositionState,
)
from app.domain.operational_signal_admissibility import (
    OperationalSignalAdmissibilityEvaluation,
    OperationalSignalState,
    SignalAdmissibilityResult,
)


class OperationalDecisionInputError(ValueError):
    """The policy cannot be evaluated because a required local input is absent."""


class OperationalDecisionPolicyService:
    """Evaluates local operational tables and aggregates their maximum severity."""

    def evaluate(
        self,
        admissibility: OperationalSignalAdmissibilityEvaluation,
        policy: OperationalDecisionPolicy,
        lid_open_duration: timedelta | None = None,
    ) -> OperationalDecisionOutcome:
        signals = {result.signal_type: result for result in admissibility.results}
        energy = self._evaluate_energy(signals)
        position = self._evaluate_position(signals)
        lid = self._evaluate_lid(signals, lid_open_duration, policy)

        local_decisions = (energy, position, lid)
        global_severity = max(decision.severity for decision in local_decisions)
        primary_reasons = tuple(
            reason
            for decision in local_decisions
            if decision.severity == global_severity
            for reason in decision.reason_codes
        )
        return OperationalDecisionOutcome(
            policy_version=policy.version,
            energy=energy,
            position=position,
            lid=lid,
            global_severity=global_severity,
            primary_reasons=primary_reasons,
        )

    @staticmethod
    def _require_signal(
        signals: dict[str, SignalAdmissibilityResult],
        signal_type: str,
    ) -> SignalAdmissibilityResult:
        signal = signals.get(signal_type)
        if signal is None:
            raise OperationalDecisionInputError(f"MISSING_REQUIRED_SIGNAL:{signal_type}")
        return signal

    def _evaluate_energy(
        self,
        signals: dict[str, SignalAdmissibilityResult],
    ) -> LocalOperationalDecision:
        main = self._require_signal(signals, "MAIN_POWER_PRESENT")
        backup = self._require_signal(signals, "BACKUP_POWER_AVAILABLE")
        if not main.admissible or not backup.admissible:
            return LocalOperationalDecision(
                domain="energy",
                state=EnergyState.ENERGY_UNKNOWN,
                severity=OperationalSeverity.DEGRADED,
                reason_codes=("ENERGY_SIGNAL_UNKNOWN",),
            )

        table = {
            (OperationalSignalState.TRUE, OperationalSignalState.TRUE): (
                EnergyState.MAIN_WITH_BACKUP,
                OperationalSeverity.NORMAL,
            ),
            (OperationalSignalState.TRUE, OperationalSignalState.FALSE): (
                EnergyState.MAIN_WITHOUT_BACKUP,
                OperationalSeverity.DEGRADED,
            ),
            (OperationalSignalState.FALSE, OperationalSignalState.TRUE): (
                EnergyState.BACKUP_POWER,
                OperationalSeverity.WARNING,
            ),
            (OperationalSignalState.FALSE, OperationalSignalState.FALSE): (
                EnergyState.NO_POWER,
                OperationalSeverity.CRITICAL,
            ),
        }
        state, severity = table[(main.state, backup.state)]
        return LocalOperationalDecision(
            domain="energy",
            state=state,
            severity=severity,
            reason_codes=() if severity is OperationalSeverity.NORMAL else (state,),
        )

    def _evaluate_position(
        self,
        signals: dict[str, SignalAdmissibilityResult],
    ) -> LocalOperationalDecision:
        reference = self._require_signal(signals, "HIVE_AT_REFERENCE")
        geofence = self._require_signal(signals, "INSIDE_GEOFENCE")
        if not reference.admissible or not geofence.admissible:
            return LocalOperationalDecision(
                domain="position",
                state=PositionState.POSITION_UNKNOWN,
                severity=OperationalSeverity.CRITICAL,
                reason_codes=("POSITION_SIGNAL_UNKNOWN",),
            )

        table = {
            (OperationalSignalState.TRUE, OperationalSignalState.TRUE): (
                PositionState.AT_REFERENCE,
                OperationalSeverity.NORMAL,
            ),
            (OperationalSignalState.FALSE, OperationalSignalState.TRUE): (
                PositionState.MOVED_INSIDE_AREA,
                OperationalSeverity.WARNING,
            ),
            (OperationalSignalState.FALSE, OperationalSignalState.FALSE): (
                PositionState.OUTSIDE_ALLOWED_AREA,
                OperationalSeverity.CRITICAL,
            ),
            (OperationalSignalState.TRUE, OperationalSignalState.FALSE): (
                PositionState.POSITION_INCONSISTENT,
                OperationalSeverity.WARNING,
            ),
        }
        state, severity = table[(reference.state, geofence.state)]
        return LocalOperationalDecision(
            domain="position",
            state=state,
            severity=severity,
            reason_codes=() if severity is OperationalSeverity.NORMAL else (state,),
        )

    def _evaluate_lid(
        self,
        signals: dict[str, SignalAdmissibilityResult],
        lid_open_duration: timedelta | None,
        policy: OperationalDecisionPolicy,
    ) -> LocalOperationalDecision:
        lid = self._require_signal(signals, "LID_CLOSED")
        if not lid.admissible:
            return LocalOperationalDecision(
                domain="lid",
                state=LidState.LID_UNKNOWN,
                severity=OperationalSeverity.WARNING,
                reason_codes=("LID_SIGNAL_UNKNOWN",),
            )
        if lid.state is OperationalSignalState.TRUE:
            return LocalOperationalDecision(
                domain="lid",
                state=LidState.CLOSED_NORMAL,
                severity=OperationalSeverity.NORMAL,
            )
        if lid_open_duration is None:
            return LocalOperationalDecision(
                domain="lid",
                state=LidState.OPEN_DURATION_UNKNOWN,
                severity=OperationalSeverity.WARNING,
                reason_codes=(LidState.OPEN_DURATION_UNKNOWN,),
            )
        if lid_open_duration < policy.recently_open_threshold:
            state = LidState.OPEN_RECENTLY
            severity = OperationalSeverity.WARNING
        elif lid_open_duration <= policy.critical_open_threshold:
            state = LidState.OPEN_PROLONGED
            severity = OperationalSeverity.WARNING
        else:
            state = LidState.OPEN_CRITICAL
            severity = OperationalSeverity.CRITICAL
        return LocalOperationalDecision(
            domain="lid",
            state=state,
            severity=severity,
            reason_codes=(state,),
        )
