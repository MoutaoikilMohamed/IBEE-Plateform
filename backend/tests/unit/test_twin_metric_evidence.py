from app.api.routes_technician import _failed_rule_codes


def test_failed_rule_codes_keeps_only_non_conform_rules() -> None:
    payload = {
        "rule_results": [
            {"rule_code": "TEMPERATURE_RANGE", "status": "passed"},
            {"rule_code": "TEMPERATURE_DELTA", "status": "warning"},
            {"rule_code": "OBSERVED_AT_ORDER", "passed": False},
        ]
    }

    assert _failed_rule_codes(payload) == [
        "TEMPERATURE_DELTA",
        "OBSERVED_AT_ORDER",
    ]


def test_failed_rule_codes_accepts_evaluation_payloads() -> None:
    payload = {
        "evaluations": [
            {"code": "HUMIDITY_RANGE", "outcome": "rejected"},
            {"code": "SOURCE_CONFIDENCE", "outcome": "conform"},
        ]
    }

    assert _failed_rule_codes(payload) == ["HUMIDITY_RANGE"]
