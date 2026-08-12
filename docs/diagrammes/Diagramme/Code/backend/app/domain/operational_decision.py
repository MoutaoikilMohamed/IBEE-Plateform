from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta
from enum import IntEnum, StrEnum


class OperationalSeverity(IntEnum):
    NORMAL = 0
    DEGRADED = 1
    WARNING = 2
    CRITICAL = 3


class EnergyState(StrEnum):
    MAIN_WITH_BACKUP = "MAIN_WITH_BACKUP"
    MAIN_WITHOUT_BACKUP = "MAIN_WITHOUT_BACKUP"
    BACKUP_POWER = "BACKUP_POWER"
    NO_POWER = "NO_POWER"
    ENERGY_UNKNOWN = "ENERGY_UNKNOWN"


class PositionState(StrEnum):
    AT_REFERENCE = "AT_REFERENCE"
    MOVED_INSIDE_AREA = "MOVED_INSIDE_AREA"
    OUTSIDE_ALLOWED_AREA = "OUTSIDE_ALLOWED_AREA"
    POSITION_INCONSISTENT = "POSITION_INCONSISTENT"
    POSITION_UNKNOWN = "POSITION_UNKNOWN"


class LidState(StrEnum):
    CLOSED_NORMAL = "CLOSED_NORMAL"
    OPEN_DURATION_UNKNOWN = "OPEN_DURATION_UNKNOWN"
    OPEN_RECENTLY = "OPEN_RECENTLY"
    OPEN_PROLONGED = "OPEN_PROLONGED"
    OPEN_CRITICAL = "OPEN_CRITICAL"
    LID_UNKNOWN = "LID_UNKNOWN"


@dataclass(frozen=True)
class LocalOperationalDecision:
    domain: str
    state: str
    severity: OperationalSeverity
    reason_codes: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class OperationalDecisionPolicy:
    version: str = "operational-policy-v1"
    recently_open_threshold: timedelta = timedelta(minutes=2)
    critical_open_threshold: timedelta = timedelta(minutes=10)


@dataclass(frozen=True)
class OperationalDecisionOutcome:
    policy_version: str
    energy: LocalOperationalDecision
    position: LocalOperationalDecision
    lid: LocalOperationalDecision
    global_severity: OperationalSeverity
    primary_reasons: tuple[str, ...]
