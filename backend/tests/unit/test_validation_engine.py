from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import HistorySnapshot, ValidationContext, ValidationDecision
from app.services.validation_engine import ValidationEngine


NOW = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)


def _context(history: HistorySnapshot | None = None) -> ValidationContext:
    return ValidationContext(
        hive_id=1,
        device_id=1,
        evaluated_at=NOW,
        history=history or HistorySnapshot(),
    )


def _command(**overrides) -> MeasurementCommand:
    values = {
        "device_eui": "70b3d57ed0061234",
        "source": "simulator",
        "source_event_id": "event-1",
        "correlation_id": "test-1",
        "observed_at": NOW - timedelta(minutes=1),
        "received_at": NOW,
        "temperature_c": 28.0,
        "humidity_pct": 61.0,
    }
    values.update(overrides)
    return MeasurementCommand(**values)


def test_accepts_a_recent_measurement_in_physical_ranges() -> None:
    result = ValidationEngine().evaluate(_command(), _context())

    assert result.decision == ValidationDecision.ACCEPTED
    assert result.score == 1.0


def test_marks_an_old_measurement_as_suspicious() -> None:
    result = ValidationEngine().evaluate(
        _command(observed_at=NOW - timedelta(minutes=16)),
        _context(),
    )

    assert result.decision == ValidationDecision.SUSPICIOUS
    assert any(rule.code == "MEASUREMENT_FRESHNESS" and not rule.passed for rule in result.rule_results)


def test_rejects_an_impossible_humidity_value() -> None:
    result = ValidationEngine().evaluate(_command(humidity_pct=130), _context())

    assert result.decision == ValidationDecision.REJECTED
    assert any(rule.code == "HUMIDITY_PHYSICAL_RANGE" and not rule.passed for rule in result.rule_results)


def test_marks_out_of_order_measurement_as_suspicious() -> None:
    result = ValidationEngine().evaluate(
        _command(observed_at=NOW - timedelta(minutes=5)),
        _context(HistorySnapshot(observed_at=NOW - timedelta(minutes=2), temperature_c=28.0)),
    )

    assert result.decision == ValidationDecision.SUSPICIOUS
    assert any(rule.code == "MEASUREMENT_ORDER" and not rule.passed for rule in result.rule_results)

