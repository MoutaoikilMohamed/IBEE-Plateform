from __future__ import annotations

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationContext, ValidationResult
from app.validation.decision_policy import DecisionPolicy
from app.validation.rules import (
    evaluate_physical_rules,
    evaluate_quality_rules,
    evaluate_temporal_rules,
)
from app.services.ruleset_service import get_active_ruleset
from app.validation.rule_catalog import RuleSetConfiguration


class ValidationEngine:
    """Runs pure validation rules before delegating the final decision."""

    def __init__(self, decision_policy: DecisionPolicy | None = None) -> None:
        self._decision_policy = decision_policy or DecisionPolicy()

    def evaluate(
        self,
        command: MeasurementCommand,
        context: ValidationContext,
        ruleset: RuleSetConfiguration | None = None,
    ) -> ValidationResult:
        active_ruleset = ruleset or get_active_ruleset()
        rule_results = [
            *evaluate_quality_rules(command, context, active_ruleset),
            *evaluate_physical_rules(command, context, active_ruleset),
            *evaluate_temporal_rules(command, context, active_ruleset),
        ]
        return self._decision_policy.decide(
            rule_results,
            ruleset_version=active_ruleset.version,
            ruleset_checksum=active_ruleset.checksum(),
        )
