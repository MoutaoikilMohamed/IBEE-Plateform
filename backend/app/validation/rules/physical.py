from __future__ import annotations

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext
from app.validation.rule_catalog import DEFAULT_RULESET, RuleSetConfiguration


def evaluate_physical_rules(
    command: MeasurementCommand,
    context: ValidationContext,
    ruleset: RuleSetConfiguration = DEFAULT_RULESET,
) -> list[RuleResult]:
    results: list[RuleResult] = []
    candidates = [
        ("TEMPERATURE_PHYSICAL_RANGE", command.temperature_c, "°C"),
        ("HUMIDITY_PHYSICAL_RANGE", command.humidity_pct, "%"),
        ("SOUND_PHYSICAL_RANGE", command.sound_level, "%"),
        ("WEIGHT_PHYSICAL_RANGE", command.weight_kg, "kg"),
        ("BATTERY_PHYSICAL_RANGE", command.battery_v, "V"),
        ("GPS_LATITUDE_RANGE", command.gps_lat, ""),
        ("GPS_LONGITUDE_RANGE", command.gps_lng, ""),
    ]
    for code, value, unit in candidates:
        configuration = ruleset.rule(code)
        if configuration.enabled:
            _range(
                results,
                code,
                value,
                configuration.parameters["minimum"],
                configuration.parameters["maximum"],
                unit,
            )
    return results


def _range(
    results: list[RuleResult],
    code: str,
    value: float | int | None,
    minimum: float,
    maximum: float,
    unit: str,
) -> None:
    if value is None:
        return
    passed = minimum <= value <= maximum
    results.append(
        RuleResult(
            code=code,
            severity=RuleSeverity.ERROR,
            passed=passed,
            message=(
                f"La valeur {value}{unit} est dans la plage physique autorisée."
                if passed
                else f"La valeur {value}{unit} est hors de la plage [{minimum}, {maximum}]{unit}."
            ),
            details={"value": value, "minimum": minimum, "maximum": maximum},
        )
    )
