from __future__ import annotations

from datetime import timedelta, timezone

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext

MAX_MEASUREMENT_AGE = timedelta(minutes=15)
MAX_FUTURE_SKEW = timedelta(minutes=2)


def evaluate_quality_rules(
    command: MeasurementCommand,
    context: ValidationContext,
) -> list[RuleResult]:
    observed_at = _as_utc(command.observed_at)
    evaluated_at = _as_utc(context.evaluated_at)
    age = evaluated_at - observed_at

    return [
        RuleResult(
            code="MEASUREMENT_VALUES_PRESENT",
            severity=RuleSeverity.ERROR,
            passed=True,
            message="La commande contient au moins une valeur capteur.",
        ),
        RuleResult(
            code="MEASUREMENT_FRESHNESS",
            severity=RuleSeverity.WARNING,
            passed=age <= MAX_MEASUREMENT_AGE,
            message=(
                "La mesure est suffisamment récente."
                if age <= MAX_MEASUREMENT_AGE
                else "La mesure est trop ancienne pour être considérée fiable."
            ),
            details={"age_seconds": round(age.total_seconds(), 3)},
        ),
        RuleResult(
            code="MEASUREMENT_NOT_IN_FUTURE",
            severity=RuleSeverity.ERROR,
            passed=age >= -MAX_FUTURE_SKEW,
            message=(
                "L'horodatage est cohérent."
                if age >= -MAX_FUTURE_SKEW
                else "L'horodatage est trop éloigné dans le futur."
            ),
            details={"clock_skew_seconds": round(-age.total_seconds(), 3)},
        ),
    ]


def _as_utc(value):
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)

