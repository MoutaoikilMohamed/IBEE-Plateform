from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationContext, ValidationDecision
from app.services.validation_engine import ValidationEngine
from app.validation.rule_catalog import (
    DEFAULT_RULESET,
    RULE_DEFINITIONS,
    RuleSetConfiguration,
)


NOW = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)


def _ruleset_with_freshness(max_age_seconds: float) -> RuleSetConfiguration:
    payload = DEFAULT_RULESET.model_dump(mode="json")
    payload["version"] = "validation-rules-test"
    for rule in payload["rules"]:
        if rule["code"] == "MEASUREMENT_FRESHNESS":
            rule["parameters"]["max_age_seconds"] = max_age_seconds
    return RuleSetConfiguration.model_validate(payload)


def test_default_ruleset_is_complete_and_has_a_deterministic_checksum() -> None:
    assert {rule.code for rule in DEFAULT_RULESET.rules} == set(RULE_DEFINITIONS)
    assert DEFAULT_RULESET.checksum() == DEFAULT_RULESET.checksum()
    assert len(DEFAULT_RULESET.checksum()) == 64


def test_ruleset_rejects_an_unknown_parameter() -> None:
    payload = DEFAULT_RULESET.model_dump(mode="json")
    payload["rules"][0]["parameters"] = {"unexpected": 1}

    with pytest.raises(ValidationError, match="expects parameters"):
        RuleSetConfiguration.model_validate(payload)


def test_engine_uses_the_external_threshold_and_traces_its_identity() -> None:
    ruleset = _ruleset_with_freshness(max_age_seconds=30)
    command = MeasurementCommand(
        device_eui="70b3d57ed0061234",
        source="simulator",
        source_event_id="event-ruleset-1",
        correlation_id="ruleset-test",
        observed_at=NOW - timedelta(seconds=31),
        received_at=NOW,
        temperature_c=28.0,
    )
    context = ValidationContext(hive_id=1, device_id=1, evaluated_at=NOW)

    result = ValidationEngine().evaluate(command, context, ruleset=ruleset)

    assert result.decision == ValidationDecision.SUSPICIOUS
    assert result.ruleset_version == ruleset.version
    assert result.ruleset_checksum == ruleset.checksum()
    assert any(
        rule.code == "MEASUREMENT_FRESHNESS" and not rule.passed
        for rule in result.rule_results
    )
