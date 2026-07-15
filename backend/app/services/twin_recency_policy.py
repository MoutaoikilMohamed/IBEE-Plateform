from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from app.domain.twin import TwinConnectivityStatus, TwinReliabilityStatus


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


@dataclass(frozen=True)
class TwinRecencyResult:
    connectivity_status: TwinConnectivityStatus
    reliability_status: TwinReliabilityStatus
    age_seconds: float | None


class TwinRecencyPolicy:
    """Derives communication and projection freshness from reliable timestamps."""

    policy_version = "twin-recency-v1"

    def __init__(
        self,
        delayed_after_seconds: float = 900,
        offline_after_seconds: float = 3600,
    ) -> None:
        if delayed_after_seconds <= 0:
            raise ValueError("delayed_after_seconds must be positive")
        if offline_after_seconds <= delayed_after_seconds:
            raise ValueError("offline_after_seconds must exceed delayed_after_seconds")
        self.delayed_after_seconds = delayed_after_seconds
        self.offline_after_seconds = offline_after_seconds

    def evaluate(
        self,
        last_reliable_measurement_at: datetime | None,
        now: datetime | None = None,
    ) -> TwinRecencyResult:
        if last_reliable_measurement_at is None:
            return TwinRecencyResult(
                connectivity_status=TwinConnectivityStatus.UNKNOWN,
                reliability_status=TwinReliabilityStatus.UNKNOWN,
                age_seconds=None,
            )

        current = _as_utc(now or datetime.now(timezone.utc))
        age_seconds = max(
            0.0,
            (current - _as_utc(last_reliable_measurement_at)).total_seconds(),
        )
        if age_seconds <= self.delayed_after_seconds:
            return TwinRecencyResult(
                TwinConnectivityStatus.ONLINE,
                TwinReliabilityStatus.FRESH,
                age_seconds,
            )
        if age_seconds <= self.offline_after_seconds:
            return TwinRecencyResult(
                TwinConnectivityStatus.DELAYED,
                TwinReliabilityStatus.STALE,
                age_seconds,
            )
        return TwinRecencyResult(
            TwinConnectivityStatus.OFFLINE,
            TwinReliabilityStatus.UNRELIABLE,
            age_seconds,
        )

    def metric_freshness(
        self,
        observed_at: datetime,
        now: datetime | None = None,
    ) -> str:
        result = self.evaluate(observed_at, now)
        if result.reliability_status == TwinReliabilityStatus.FRESH:
            return "fresh"
        if result.reliability_status == TwinReliabilityStatus.STALE:
            return "stale"
        return "expired"
