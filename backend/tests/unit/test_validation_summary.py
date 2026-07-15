from __future__ import annotations

from types import SimpleNamespace

from app.api.routes_technician import _build_validation_summary


def _trace(
    decision: str,
    latency: float,
    *rule_results: dict,
) -> SimpleNamespace:
    return SimpleNamespace(
        decision=decision,
        processing_latency_ms=latency,
        result_payload={"rule_results": list(rule_results)},
    )


def test_validation_summary_uses_only_validation_decisions_for_acceptance_rate() -> None:
    traces = [
        _trace("accepted", 10, {
            "code": "MEASUREMENT_FRESHNESS",
            "severity": "warning",
            "passed": True,
        }),
        _trace("accepted", 20, {
            "code": "MEASUREMENT_FRESHNESS",
            "severity": "warning",
            "passed": True,
        }),
        _trace("suspicious", 30, {
            "code": "TEMPERATURE_DELTA",
            "severity": "warning",
            "passed": False,
        }),
        _trace("rejected", 40, {
            "code": "HUMIDITY_PHYSICAL_RANGE",
            "severity": "error",
            "passed": False,
        }),
    ]

    summary = _build_validation_summary(traces, period_hours=24)

    assert summary["evaluated"] == 4
    assert summary["accepted"] == 2
    assert summary["suspicious"] == 1
    assert summary["rejected"] == 1
    assert summary["acceptance_rate"] == 50.0
    assert summary["twin_protected"] == 2
    assert summary["average_processing_latency_ms"] == 25.0


def test_validation_summary_aggregates_only_failed_rule_results() -> None:
    traces = [
        _trace("suspicious", 10, {
            "code": "TEMPERATURE_DELTA",
            "severity": "warning",
            "passed": False,
        }),
        _trace("accepted", 10, {
            "code": "TEMPERATURE_DELTA",
            "severity": "warning",
            "passed": True,
        }),
    ]

    summary = _build_validation_summary(traces, period_hours=24)
    violation = summary["rule_violations"][0]

    assert violation["code"] == "TEMPERATURE_DELTA"
    assert violation["category"] == "temporal"
    assert violation["evaluated"] == 2
    assert violation["violations"] == 1
    assert violation["suspicious_decisions"] == 1
    assert violation["rejected_decisions"] == 0
