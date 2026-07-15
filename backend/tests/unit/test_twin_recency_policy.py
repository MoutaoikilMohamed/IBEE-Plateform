from datetime import datetime, timedelta, timezone

import pytest

from app.domain.twin import TwinConnectivityStatus, TwinReliabilityStatus
from app.services.twin_recency_policy import TwinRecencyPolicy


NOW = datetime(2026, 7, 14, 12, 0, tzinfo=timezone.utc)
POLICY = TwinRecencyPolicy(delayed_after_seconds=900, offline_after_seconds=3600)


def test_recent_reliable_measurement_keeps_the_twin_fresh_and_online() -> None:
    result = POLICY.evaluate(NOW - timedelta(minutes=4), NOW)

    assert result.connectivity_status == TwinConnectivityStatus.ONLINE
    assert result.reliability_status == TwinReliabilityStatus.FRESH


def test_delayed_measurement_marks_the_projection_stale() -> None:
    result = POLICY.evaluate(NOW - timedelta(minutes=20), NOW)

    assert result.connectivity_status == TwinConnectivityStatus.DELAYED
    assert result.reliability_status == TwinReliabilityStatus.STALE


def test_sensor_silence_marks_connectivity_offline_without_changing_health() -> None:
    result = POLICY.evaluate(NOW - timedelta(hours=2), NOW)

    assert result.connectivity_status == TwinConnectivityStatus.OFFLINE
    assert result.reliability_status == TwinReliabilityStatus.UNRELIABLE
    assert POLICY.metric_freshness(NOW - timedelta(hours=2), NOW) == "expired"


def test_twin_without_reliable_measurement_remains_unknown() -> None:
    result = POLICY.evaluate(None, NOW)

    assert result.connectivity_status == TwinConnectivityStatus.UNKNOWN
    assert result.reliability_status == TwinReliabilityStatus.UNKNOWN
    assert result.age_seconds is None


def test_invalid_recency_thresholds_are_rejected() -> None:
    with pytest.raises(ValueError):
        TwinRecencyPolicy(delayed_after_seconds=900, offline_after_seconds=300)
