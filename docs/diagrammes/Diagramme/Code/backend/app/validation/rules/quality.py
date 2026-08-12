from __future__ import annotations

from datetime import timedelta, timezone

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext
from app.validation.rule_catalog import DEFAULT_RULESET, RuleSetConfiguration


def evaluate_quality_rules(
    command: MeasurementCommand,
    context: ValidationContext,
    ruleset: RuleSetConfiguration = DEFAULT_RULESET,
) -> list[RuleResult]:
    values_present = ruleset.rule("MEASUREMENT_VALUES_PRESENT")
    freshness = ruleset.rule("MEASUREMENT_FRESHNESS")
    future = ruleset.rule("MEASUREMENT_NOT_IN_FUTURE")
    max_measurement_age = timedelta(seconds=freshness.parameters["max_age_seconds"])
    max_future_skew = timedelta(seconds=future.parameters["max_future_skew_seconds"])
    observed_at = _as_utc(command.observed_at)
    evaluated_at = _as_utc(context.evaluated_at)
    age = evaluated_at - observed_at

    results: list[RuleResult] = []
    if values_present.enabled:
        results.append(RuleResult(
            code="MEASUREMENT_VALUES_PRESENT",
            severity=RuleSeverity.ERROR,
            passed=True,
            message="La commande contient au moins une valeur capteur.",
        ))
    if freshness.enabled:
        results.append(RuleResult(
            code="MEASUREMENT_FRESHNESS",
            severity=RuleSeverity.WARNING,
            passed=age <= max_measurement_age,
            message=(
                "La mesure est suffisamment récente."
                if age <= max_measurement_age
                else "La mesure est trop ancienne pour être considérée fiable."
            ),
            details={"age_seconds": round(age.total_seconds(), 3)},
        ))
    if future.enabled:
        results.append(RuleResult(
            code="MEASUREMENT_NOT_IN_FUTURE",
            severity=RuleSeverity.ERROR,
            passed=age >= -max_future_skew,
            message=(
                "L'horodatage est cohérent."
                if age >= -max_future_skew
                else "L'horodatage est trop éloigné dans le futur."
            ),
            details={"clock_skew_seconds": round(-age.total_seconds(), 3)},
        ))
    return results


def _as_utc(value):
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)
