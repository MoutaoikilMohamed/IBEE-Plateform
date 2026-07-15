from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


RuleFamily = Literal["quality", "physical", "temporal"]
RuleSeverityName = Literal["info", "warning", "error"]


class RuleTestCase(BaseModel):
    label: str
    input: str
    expected: Literal["PASS", "VIOLATION", "NOT_APPLICABLE"]


class RuleDefinition(BaseModel):
    model_config = ConfigDict(frozen=True)

    code: str
    name: str
    family: RuleFamily
    fields: list[str]
    condition_template: str
    severity: RuleSeverityName
    violation_effect: str
    justification: str
    applicable_when: str
    source_file: str
    tests: list[RuleTestCase] = Field(default_factory=list)


class RuleConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    enabled: bool = True
    parameters: dict[str, float] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_known_parameters(self) -> "RuleConfiguration":
        expected = RULE_PARAMETER_NAMES.get(self.code)
        if expected is None:
            raise ValueError(f"unknown rule code: {self.code}")
        provided = set(self.parameters)
        if provided != expected:
            raise ValueError(
                f"rule {self.code} expects parameters {sorted(expected)}, "
                f"received {sorted(provided)}"
            )
        if expected == {"minimum", "maximum"}:
            if self.parameters["minimum"] >= self.parameters["maximum"]:
                raise ValueError(f"rule {self.code} requires minimum < maximum")
        if any(name.startswith("max") and value < 0 for name, value in self.parameters.items()):
            raise ValueError(f"rule {self.code} requires non-negative maximum values")
        return self


class RuleSetConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: str = Field(pattern=r"^[a-z0-9][a-z0-9._-]+$")
    rules: list[RuleConfiguration]

    @model_validator(mode="after")
    def validate_unique_and_complete(self) -> "RuleSetConfiguration":
        codes = [rule.code for rule in self.rules]
        if len(codes) != len(set(codes)):
            raise ValueError("a ruleset cannot contain duplicate rule codes")
        missing = set(RULE_DEFINITIONS) - set(codes)
        if missing:
            raise ValueError(f"ruleset is missing rule codes: {sorted(missing)}")
        return self

    def rule(self, code: str) -> RuleConfiguration:
        return next(rule for rule in self.rules if rule.code == code)

    def checksum(self) -> str:
        canonical = json.dumps(
            self.model_dump(mode="json"),
            sort_keys=True,
            separators=(",", ":"),
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _definition(
    code: str,
    name: str,
    family: RuleFamily,
    fields: list[str],
    condition: str,
    severity: RuleSeverityName,
    justification: str,
    applicable_when: str,
    source_file: str,
    tests: list[tuple[str, str, str]],
) -> RuleDefinition:
    effect = {
        "error": "REJECTED → IngestionQuarantine",
        "warning": "SUSPICIOUS → ObservationCandidate",
        "info": "Information uniquement",
    }[severity]
    return RuleDefinition(
        code=code,
        name=name,
        family=family,
        fields=fields,
        condition_template=condition,
        severity=severity,
        violation_effect=effect,
        justification=justification,
        applicable_when=applicable_when,
        source_file=source_file,
        tests=[RuleTestCase(label=label, input=value, expected=expected) for label, value, expected in tests],
    )


RULE_DEFINITIONS: dict[str, RuleDefinition] = {
    definition.code: definition
    for definition in [
        _definition("MEASUREMENT_VALUES_PRESENT", "Présence d'une mesure", "quality", ["MeasurementCommand"], "au moins une valeur capteur est présente", "error", "Une commande vide ne représente aucune observation.", "Toujours, après validation canonique.", "validation/rules/quality.py", [("Commande renseignée", "temperature_c=25", "PASS")]),
        _definition("MEASUREMENT_FRESHNESS", "Fraîcheur de la mesure", "quality", ["observed_at", "evaluated_at"], "evaluated_at - observed_at ≤ {max_age_seconds} s", "warning", "Une mesure trop ancienne ne doit pas modifier automatiquement l'état fiable.", "Toute commande horodatée.", "validation/rules/quality.py", [("À la limite", "âge=900 s", "PASS"), ("Trop ancienne", "âge=901 s", "VIOLATION")]),
        _definition("MEASUREMENT_NOT_IN_FUTURE", "Horodatage futur", "quality", ["observed_at", "evaluated_at"], "observed_at ≤ evaluated_at + {max_future_skew_seconds} s", "error", "Une dérive future importante indique une horloge ou une trame incohérente.", "Toute commande horodatée.", "validation/rules/quality.py", [("Tolérance", "+120 s", "PASS"), ("Hors tolérance", "+121 s", "VIOLATION")]),
        _definition("TEMPERATURE_PHYSICAL_RANGE", "Température physique", "physical", ["temperature_c"], "{minimum} ≤ temperature_c ≤ {maximum} °C", "error", "La plage représente une validité technique, pas un diagnostic apicole.", "temperature_c est présente.", "validation/rules/physical.py", [("Minimum", "-40 °C", "PASS"), ("Maximum", "85 °C", "PASS"), ("Hors plage", "86 °C", "VIOLATION")]),
        _definition("HUMIDITY_PHYSICAL_RANGE", "Humidité physique", "physical", ["humidity_pct"], "{minimum} ≤ humidity_pct ≤ {maximum} %", "error", "L'humidité relative ne peut pas sortir de l'intervalle physique 0–100 %.", "humidity_pct est présente.", "validation/rules/physical.py", [("Minimum", "0 %", "PASS"), ("Nominale", "65 %", "PASS"), ("Hors plage", "101 %", "VIOLATION")]),
        _definition("SOUND_PHYSICAL_RANGE", "Niveau sonore physique", "physical", ["sound_level"], "{minimum} ≤ sound_level ≤ {maximum} %", "error", "Le codec normalise le signal sonore sur 0–100 %.", "sound_level est présent.", "validation/rules/physical.py", [("Nominal", "50 %", "PASS"), ("Hors plage", "101 %", "VIOLATION")]),
        _definition("WEIGHT_PHYSICAL_RANGE", "Poids physique", "physical", ["weight_kg"], "{minimum} ≤ weight_kg ≤ {maximum} kg", "error", "Un poids négatif ou hors capacité est techniquement impossible.", "weight_kg est présent.", "validation/rules/physical.py", [("Minimum", "0 kg", "PASS"), ("Hors plage", "501 kg", "VIOLATION")]),
        _definition("BATTERY_PHYSICAL_RANGE", "Tension batterie", "physical", ["battery_v"], "{minimum} ≤ battery_v ≤ {maximum} V", "error", "La valeur doit rester dans une enveloppe électrique plausible.", "battery_v est présente.", "validation/rules/physical.py", [("Nominale", "3.9 V", "PASS"), ("Hors plage", "21 V", "VIOLATION")]),
        _definition("GPS_LATITUDE_RANGE", "Latitude GPS", "physical", ["gps_lat"], "{minimum} ≤ gps_lat ≤ {maximum}", "error", "Une latitude WGS84 valide appartient à [-90, 90].", "gps_lat est présente.", "validation/rules/physical.py", [("Limite", "90", "PASS"), ("Hors plage", "91", "VIOLATION")]),
        _definition("GPS_LONGITUDE_RANGE", "Longitude GPS", "physical", ["gps_lng"], "{minimum} ≤ gps_lng ≤ {maximum}", "error", "Une longitude WGS84 valide appartient à [-180, 180].", "gps_lng est présente.", "validation/rules/physical.py", [("Limite", "180", "PASS"), ("Hors plage", "181", "VIOLATION")]),
        _definition("HISTORY_AVAILABLE", "Historique fiable disponible", "temporal", ["history.observed_at"], "historique absent → contrôles de delta non applicables", "info", "L'absence d'historique est une information, pas une anomalie.", "Aucune observation fiable précédente.", "validation/rules/temporal.py", [("Premier message", "history=None", "PASS")]),
        _definition("MEASUREMENT_ORDER", "Ordre des mesures", "temporal", ["observed_at", "history.observed_at"], "observed_at > dernière mesure fiable", "warning", "Une mesure désordonnée exige une revue avant d'être déclarée fiable.", "Un historique fiable existe.", "validation/rules/temporal.py", [("Nouvelle", "10:05 > 10:00", "PASS"), ("Ancienne", "09:55 < 10:00", "VIOLATION")]),
        _definition("TEMPERATURE_DELTA", "Variation de température", "temporal", ["temperature_c", "history.temperature_c"], "|temperature_c - précédente| ≤ {maximum_delta} °C", "warning", "Une variation brutale peut être plausible mais requiert une confirmation.", "Les deux températures sont disponibles.", "validation/rules/temporal.py", [("Limite", "delta=20", "PASS"), ("Excessive", "delta=21", "VIOLATION")]),
        _definition("HUMIDITY_DELTA", "Variation d'humidité", "temporal", ["humidity_pct", "history.humidity_pct"], "|humidity_pct - précédente| ≤ {maximum_delta} %", "warning", "Une variation brutale doit être isolée avant projection.", "Les deux humidités sont disponibles.", "validation/rules/temporal.py", [("Limite", "delta=50", "PASS"), ("Excessive", "delta=51", "VIOLATION")]),
        _definition("WEIGHT_DELTA", "Variation de poids", "temporal", ["weight_kg", "history.weight_kg"], "|weight_kg - précédent| ≤ {maximum_delta} kg", "warning", "Une rupture importante de poids nécessite une revue métier.", "Les deux poids sont disponibles.", "validation/rules/temporal.py", [("Limite", "delta=50", "PASS"), ("Excessive", "delta=51", "VIOLATION")]),
    ]
}


RULE_PARAMETER_NAMES: dict[str, set[str]] = {
    code: (
        {"max_age_seconds"} if code == "MEASUREMENT_FRESHNESS"
        else {"max_future_skew_seconds"} if code == "MEASUREMENT_NOT_IN_FUTURE"
        else {"minimum", "maximum"} if code.endswith("_RANGE")
        else {"maximum_delta"} if code.endswith("_DELTA")
        else set()
    )
    for code in RULE_DEFINITIONS
}


def load_ruleset(path: Path | None = None) -> RuleSetConfiguration:
    config_path = path or Path(__file__).resolve().parents[2] / "config" / "validation-rules-v1.json"
    return RuleSetConfiguration.model_validate_json(config_path.read_text(encoding="utf-8"))


DEFAULT_RULESET = load_ruleset()


def render_condition(definition: RuleDefinition, configuration: RuleConfiguration) -> str:
    return definition.condition_template.format(**configuration.parameters)


def ruleset_snapshot(ruleset: RuleSetConfiguration) -> dict[str, Any]:
    return ruleset.model_dump(mode="json")
