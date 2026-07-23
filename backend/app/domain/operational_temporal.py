from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import StrEnum


class OperationalTemporalDecision(StrEnum):
    TEMPORALLY_ACCEPTED = "temporally_accepted"
    LATE_HISTORICAL_ONLY = "late_historical_only"
    TEMPORAL_QUARANTINE = "temporal_quarantine"


@dataclass(frozen=True)
class LastReliableOperationalEvent:
    boot_id: str
    sequence_number: int
    observed_at: datetime


@dataclass(frozen=True)
class OperationalTemporalPolicy:
    future_tolerance: timedelta = timedelta(minutes=2)
    clock_tolerance: timedelta = timedelta(minutes=2)
    max_projection_age: timedelta = timedelta(minutes=15)
    max_upstream_delay: timedelta = timedelta(minutes=10)
    max_consumer_delay: timedelta = timedelta(minutes=5)


@dataclass(frozen=True)
class OperationalTemporalEvaluation:
    decision: OperationalTemporalDecision
    reason_code: str | None = None
    warnings: tuple[str, ...] = field(default_factory=tuple)
    upstream_delay: timedelta | None = None
    consumer_delay: timedelta | None = None
    total_delay: timedelta | None = None
