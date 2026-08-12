from __future__ import annotations

from app.domain.operational_observation_command import OperationalObservationCommand, OperationalSignal
from app.domain.operational_signal_admissibility import (
    OperationalSignalAdmissibilityEvaluation,
    OperationalSignalState,
    SignalAdmissibilityResult,
)


class OperationalSignalAdmissibilityService:
    """Converts firmware-declared signal health into safe state-machine inputs."""

    def evaluate(
        self,
        command: OperationalObservationCommand,
    ) -> OperationalSignalAdmissibilityEvaluation:
        return OperationalSignalAdmissibilityEvaluation(
            results=tuple(self._evaluate_signal(signal) for signal in command.signals)
        )

    @staticmethod
    def _evaluate_signal(signal: OperationalSignal) -> SignalAdmissibilityResult:
        if signal.acquisition_status == "OK" and isinstance(signal.value, bool):
            return SignalAdmissibilityResult(
                signal_type=signal.signal_type,
                raw_value=signal.value,
                acquisition_status=signal.acquisition_status,
                state=(
                    OperationalSignalState.TRUE
                    if signal.value
                    else OperationalSignalState.FALSE
                ),
                admissible=True,
            )

        reason_code = (
            "SIGNAL_VALUE_MISSING"
            if signal.acquisition_status == "OK"
            else signal.acquisition_status
        )
        return SignalAdmissibilityResult(
            signal_type=signal.signal_type,
            raw_value=signal.value,
            acquisition_status=signal.acquisition_status,
            state=OperationalSignalState.UNKNOWN,
            admissible=False,
            reason_code=reason_code,
        )
