from __future__ import annotations

from datetime import timezone

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext


def evaluate_temporal_rules(
    command: MeasurementCommand,
    context: ValidationContext,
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
        ]

    observed_at = _as_utc(command.observed_at)
    previous_at = _as_utc(previous.observed_at)
    is_in_order = observed_at > previous_at
    results = [
        RuleResult(
            code="MEASUREMENT_ORDER",
            severity=RuleSeverity.WARNING,
            passed=is_in_order,
            message=(
                "La mesure est postérieure à la dernière mesure fiable."
                if is_in_order
                else "La mesure est plus ancienne que la dernière mesure fiable."
            ),
            details={"previous_observed_at": previous_at.isoformat()},
        )
    ]
    _delta(results, "TEMPERATURE_DELTA", command.temperature_c, previous.temperature_c, 20)
    _delta(results, "HUMIDITY_DELTA", command.humidity_pct, previous.humidity_pct, 50)
    _delta(results, "WEIGHT_DELTA", command.weight_kg, previous.weight_kg, 50)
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

