from app.domain.validation import RuleResult, RuleSeverity, ValidationDecision
from app.validation.decision_policy import DecisionPolicy


def test_error_rule_rejects_the_measurement() -> None:
    result = DecisionPolicy().decide(
        [RuleResult(code="RANGE", severity=RuleSeverity.ERROR, passed=False, message="bad")]
    )

    assert result.decision == ValidationDecision.REJECTED


def test_warning_rule_marks_the_measurement_suspicious() -> None:
    result = DecisionPolicy().decide(
        [RuleResult(code="FRESHNESS", severity=RuleSeverity.WARNING, passed=False, message="late")]
    )

    assert result.decision == ValidationDecision.SUSPICIOUS

