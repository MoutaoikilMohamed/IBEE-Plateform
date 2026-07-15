from __future__ import annotations

from app.domain.validation import (
    RuleResult,
    RuleSeverity,
    ValidationDecision,
    ValidationResult,
)


class DecisionPolicy:
    """Turns rule evidence into one explicit business decision.

    The score is an explanatory dashboard indicator only. The decision is made
    exclusively from failed rule severities: ERROR rejects, WARNING suspends
    the measurement as suspicious.
    """

    def decide(
        self,
        rule_results: list[RuleResult],
        *,
        ruleset_version: str = "validation-rules-v1",
        ruleset_checksum: str | None = None,
    ) -> ValidationResult:
        failed = [result for result in rule_results if not result.passed]
        errors = [result for result in failed if result.severity == RuleSeverity.ERROR]
        warnings = [result for result in failed if result.severity == RuleSeverity.WARNING]

        if errors:
            decision = ValidationDecision.REJECTED
        elif warnings:
            decision = ValidationDecision.SUSPICIOUS
        else:
            decision = ValidationDecision.ACCEPTED

        # A transparent display score: warning=-15 points, error=-50 points.
        score = max(0.0, 1.0 - len(warnings) * 0.15 - len(errors) * 0.5)
        return ValidationResult(
            decision=decision,
            rule_results=rule_results,
            score=round(score, 3),
            ruleset_version=ruleset_version,
            ruleset_checksum=ruleset_checksum,
        )
