from __future__ import annotations

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationContext, ValidationResult
from app.validation.decision_policy import DecisionPolicy
from app.validation.rules import (
    evaluate_physical_rules,
    evaluate_quality_rules,
    evaluate_temporal_rules,
)


class ValidationEngine:
    """Runs pure validation rules before delegating the final decision."""

    def __init__(self, decision_policy: DecisionPolicy | None = None) -> None:
        self._decision_policy = decision_policy or DecisionPolicy()

    def evaluate(
        self,
        command: MeasurementCommand,
        context: ValidationContext,
    ) -> ValidationResult:
        rule_results = [
            *evaluate_quality_rules(command, context),
            *evaluate_physical_rules(command, context),
            *evaluate_temporal_rules(command, context),
        ]
        return self._decision_policy.decide(rule_results)

