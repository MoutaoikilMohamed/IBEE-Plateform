from __future__ import annotations

from datetime import timezone

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext
from app.validation.rule_catalog import DEFAULT_RULESET, RuleSetConfiguration


def evaluate_temporal_rules(
    command: MeasurementCommand,
    context: ValidationContext,
    ruleset: RuleSetConfiguration = DEFAULT_RULESET,
) -> list[RuleResult]:
    previous = context.history
    if previous.observed_at is None:
        return [
            RuleResult(
                code="HISTORY_AVAILABLE",
                severity=RuleSeverity.INFO,
                passed=True,
                message="Aucun historique fiable précédent : contrôles temporels ignorés.",
            )
        ] if ruleset.rule("HISTORY_AVAILABLE").enabled else []

    observed_at = _as_utc(command.observed_at)
    previous_at = _as_utc(previous.observed_at)
    is_in_order = observed_at > previous_at
    results: list[RuleResult] = []
    if ruleset.rule("MEASUREMENT_ORDER").enabled:
        results.append(RuleResult(
            code="MEASUREMENT_ORDER",
            severity=RuleSeverity.WARNING,
            passed=is_in_order,
            message=(
                "La mesure est postérieure à la dernière mesure fiable."
                if is_in_order
                else "La mesure est plus ancienne que la dernière mesure fiable."
            ),
            details={"previous_observed_at": previous_at.isoformat()},
        ))
    candidates = [
        ("TEMPERATURE_DELTA", command.temperature_c, previous.temperature_c),
        ("HUMIDITY_DELTA", command.humidity_pct, previous.humidity_pct),
        ("WEIGHT_DELTA", command.weight_kg, previous.weight_kg),
    ]
    for code, value, previous_value in candidates:
        configuration = ruleset.rule(code)
        if configuration.enabled:
            _delta(
                results,
                code,
                value,
                previous_value,
                configuration.parameters["maximum_delta"],
            )
    return results


def _delta(
    results: list[RuleResult],
    code: str,
    value: float | None,
    previous: float | None,
    maximum_delta: float,
) -> None:
    if value is None or previous is None:
        return
    delta = abs(value - previous)
    passed = delta <= maximum_delta
    results.append(
        RuleResult(
            code=code,
            severity=RuleSeverity.WARNING,
            passed=passed,
            message=(
                "La variation entre deux mesures est cohérente."
                if passed
                else "La variation entre deux mesures dépasse le seuil de contrôle."
            ),
            details={"delta": delta, "maximum_delta": maximum_delta},
        )
    )


def _as_utc(value):
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)
