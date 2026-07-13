from __future__ import annotations

from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import RuleResult, RuleSeverity, ValidationContext


def evaluate_physical_rules(
    command: MeasurementCommand,
    context: ValidationContext,
) -> list[RuleResult]:
    results: list[RuleResult] = []
    _range(results, "TEMPERATURE_PHYSICAL_RANGE", command.temperature_c, -40, 85, "°C")
    _range(results, "HUMIDITY_PHYSICAL_RANGE", command.humidity_pct, 0, 100, "%")
    _range(results, "SOUND_PHYSICAL_RANGE", command.sound_level, 0, 100, "%")
    _range(results, "WEIGHT_PHYSICAL_RANGE", command.weight_kg, 0, 500, "kg")
    _range(results, "BATTERY_PHYSICAL_RANGE", command.battery_v, 0, 20, "V")
    _range(results, "GPS_LATITUDE_RANGE", command.gps_lat, -90, 90, "")
    _range(results, "GPS_LONGITUDE_RANGE", command.gps_lng, -180, 180, "")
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

