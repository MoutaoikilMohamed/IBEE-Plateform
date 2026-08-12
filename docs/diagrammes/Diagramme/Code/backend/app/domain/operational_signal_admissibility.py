from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from app.domain.operational_observation_command import (
    AcquisitionStatus,
    OperationalSignalType,
)


class OperationalSignalState(StrEnum):
    TRUE = "true"
    FALSE = "false"
    UNKNOWN = "unknown"


@dataclass(frozen=True)
class SignalAdmissibilityResult:
    """The business-safe interpretation of one raw operational signal."""

    signal_type: OperationalSignalType
    raw_value: bool | None
    acquisition_status: AcquisitionStatus
    state: OperationalSignalState
    admissible: bool
    reason_code: str | None = None


@dataclass(frozen=True)
class OperationalSignalAdmissibilityEvaluation:
    results: tuple[SignalAdmissibilityResult, ...]

    @property
    def unavailable_signals(self) -> tuple[SignalAdmissibilityResult, ...]:
        return tuple(result for result in self.results if not result.admissible)
