from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum, StrEnum
from typing import Protocol

from app.biological_state.command import BiologicalObservationCommand


class BiologicalThresholds(Protocol):
    """Threshold values required by the biological decision policy.

    The policy depends on this small domain contract rather than the
    persistence-backed threshold module so it stays independently testable.
    """

    temp_normal_max: float
    temp_warning_max: float
    temp_degraded_max: float
    hum_normal_max: float
    hum_warning_max: float
    hum_degraded_max: float
    battery_normal_min: float
    battery_warning_min: float
    battery_degraded_min: float


class BiologicalSeverity(IntEnum):
    NORMAL = 0
    DEGRADED = 1
    WARNING = 2
    CRITICAL = 3


class BiologicalState(StrEnum):
    TEMPERATURE_UNKNOWN = "TEMPERATURE_UNKNOWN"
    TEMPERATURE_NORMAL = "TEMPERATURE_NORMAL"
    TEMPERATURE_ATTENTION = "TEMPERATURE_ATTENTION"
    TEMPERATURE_DEGRADED = "TEMPERATURE_DEGRADED"
    TEMPERATURE_CRITICAL = "TEMPERATURE_CRITICAL"
    HUMIDITY_UNKNOWN = "HUMIDITY_UNKNOWN"
    HUMIDITY_NORMAL = "HUMIDITY_NORMAL"
    HUMIDITY_ATTENTION = "HUMIDITY_ATTENTION"
    HUMIDITY_DEGRADED = "HUMIDITY_DEGRADED"
    HUMIDITY_CRITICAL = "HUMIDITY_CRITICAL"
    BATTERY_UNKNOWN = "BATTERY_UNKNOWN"
    BATTERY_NORMAL = "BATTERY_NORMAL"
    BATTERY_LOW = "BATTERY_LOW"
    BATTERY_DEGRADED = "BATTERY_DEGRADED"
    BATTERY_CRITICAL = "BATTERY_CRITICAL"
    DOOR_UNKNOWN = "DOOR_UNKNOWN"
    DOOR_CLOSED = "DOOR_CLOSED"
    DOOR_OPEN = "DOOR_OPEN"
    WEIGHT_RECORDED = "WEIGHT_RECORDED"
    WEIGHT_UNKNOWN = "WEIGHT_UNKNOWN"


@dataclass(frozen=True)
class LocalBiologicalDecision:
    table: str
    state: BiologicalState
    severity: BiologicalSeverity
    reason_codes: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class BiologicalDecisionPolicy:
    """Illustrative laboratory thresholds, to be expert-approved before production use."""

    version: str = "biological-laboratory-policy-v1"
    temperature_normal_min: float = 30.0
    temperature_normal_max: float = 37.0
    temperature_warning_max: float | None = None
    temperature_degraded_max: float | None = None
    temperature_critical_min: float = 25.0
    temperature_critical_max: float = 40.0
    humidity_normal_min: float = 40.0
    humidity_normal_max: float = 75.0
    humidity_warning_max: float | None = None
    humidity_degraded_max: float | None = None
    humidity_critical_min: float = 30.0
    humidity_critical_max: float = 85.0
    battery_normal_min: float = 3.5
    battery_warning_min: float | None = None
    battery_degraded_min: float | None = None
    battery_critical_min: float = 3.1


def policy_from_thresholds(thresholds: BiologicalThresholds, *, version: str) -> "BiologicalDecisionPolicy":
    """Build the biological read policy from the profile active on a hive."""

    return BiologicalDecisionPolicy(
        version=version,
        temperature_normal_max=thresholds.temp_normal_max,
        temperature_warning_max=thresholds.temp_warning_max,
        temperature_degraded_max=thresholds.temp_degraded_max,
        temperature_critical_max=thresholds.temp_degraded_max,
        humidity_normal_max=thresholds.hum_normal_max,
        humidity_warning_max=thresholds.hum_warning_max,
        humidity_degraded_max=thresholds.hum_degraded_max,
        humidity_critical_max=thresholds.hum_degraded_max,
        battery_normal_min=thresholds.battery_normal_min,
        battery_warning_min=thresholds.battery_warning_min,
        battery_degraded_min=thresholds.battery_degraded_min,
        battery_critical_min=thresholds.battery_degraded_min,
    )


@dataclass(frozen=True)
class BiologicalDecisionOutcome:
    policy_version: str
    temperature: LocalBiologicalDecision
    humidity: LocalBiologicalDecision
    battery: LocalBiologicalDecision
    door: LocalBiologicalDecision
    weight: LocalBiologicalDecision
    global_severity: BiologicalSeverity
    primary_reasons: tuple[str, ...]


class BiologicalDecisionPolicyService:
    """Evaluates independent biological decision tables then aggregates severity."""

    def evaluate(
        self,
        command: BiologicalObservationCommand,
        policy: BiologicalDecisionPolicy | None = None,
    ) -> BiologicalDecisionOutcome:
        active_policy = policy or BiologicalDecisionPolicy()
        temperature = self._temperature(command.measurements.temperature_c, active_policy)
        humidity = self._humidity(command.measurements.humidity_pct, active_policy)
        battery = self._battery(command.measurements.battery_v, active_policy)
        door = self._door(command.measurements.door_open)
        weight = self._weight(command.measurements.weight_kg)
        decisions = (temperature, humidity, battery, door, weight)
        global_severity = max(decision.severity for decision in decisions)
        reasons = tuple(
            reason
            for decision in decisions
            if decision.severity == global_severity
            for reason in decision.reason_codes
        )
        return BiologicalDecisionOutcome(
            policy_version=active_policy.version,
            temperature=temperature,
            humidity=humidity,
            battery=battery,
            door=door,
            weight=weight,
            global_severity=global_severity,
            primary_reasons=reasons,
        )

    @staticmethod
    def _temperature(value: float | None, policy: BiologicalDecisionPolicy) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_UNKNOWN, BiologicalSeverity.DEGRADED, ("TEMPERATURE_MISSING",))
        if (
            policy.temperature_warning_max is None
            or policy.temperature_degraded_max is None
        ):
            if value < policy.temperature_critical_min or value > policy.temperature_critical_max:
                return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_CRITICAL, BiologicalSeverity.CRITICAL, ("TEMPERATURE_OUTSIDE_CRITICAL_RANGE",))
            if value < policy.temperature_normal_min or value > policy.temperature_normal_max:
                return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_ATTENTION, BiologicalSeverity.WARNING, ("TEMPERATURE_OUTSIDE_NORMAL_RANGE",))
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_NORMAL, BiologicalSeverity.NORMAL)

        if value < policy.temperature_critical_min or value > policy.temperature_degraded_max:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_CRITICAL, BiologicalSeverity.CRITICAL, ("TEMPERATURE_OUTSIDE_CRITICAL_RANGE",))
        if value < policy.temperature_normal_min:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_ATTENTION, BiologicalSeverity.WARNING, ("TEMPERATURE_OUTSIDE_NORMAL_RANGE",))
        if value > policy.temperature_warning_max:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_DEGRADED, BiologicalSeverity.DEGRADED, ("TEMPERATURE_DEGRADED_RANGE",))
        if value > policy.temperature_normal_max:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_ATTENTION, BiologicalSeverity.WARNING, ("TEMPERATURE_ATTENTION_RANGE",))
        return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_NORMAL, BiologicalSeverity.NORMAL)

    @staticmethod
    def _humidity(value: float | None, policy: BiologicalDecisionPolicy) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_UNKNOWN, BiologicalSeverity.DEGRADED, ("HUMIDITY_MISSING",))
        if policy.humidity_warning_max is None or policy.humidity_degraded_max is None:
            if value < policy.humidity_critical_min or value > policy.humidity_critical_max:
                return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_CRITICAL, BiologicalSeverity.CRITICAL, ("HUMIDITY_OUTSIDE_CRITICAL_RANGE",))
            if value < policy.humidity_normal_min or value > policy.humidity_normal_max:
                return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_ATTENTION, BiologicalSeverity.WARNING, ("HUMIDITY_OUTSIDE_NORMAL_RANGE",))
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_NORMAL, BiologicalSeverity.NORMAL)

        if value < policy.humidity_critical_min or value > policy.humidity_degraded_max:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_CRITICAL, BiologicalSeverity.CRITICAL, ("HUMIDITY_OUTSIDE_CRITICAL_RANGE",))
        if value < policy.humidity_normal_min:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_ATTENTION, BiologicalSeverity.WARNING, ("HUMIDITY_OUTSIDE_NORMAL_RANGE",))
        if value > policy.humidity_warning_max:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_DEGRADED, BiologicalSeverity.DEGRADED, ("HUMIDITY_DEGRADED_RANGE",))
        if value > policy.humidity_normal_max:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_ATTENTION, BiologicalSeverity.WARNING, ("HUMIDITY_ATTENTION_RANGE",))
        return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_NORMAL, BiologicalSeverity.NORMAL)

    @staticmethod
    def _battery(value: float | None, policy: BiologicalDecisionPolicy) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_UNKNOWN, BiologicalSeverity.DEGRADED, ("BATTERY_MISSING",))
        if policy.battery_warning_min is None or policy.battery_degraded_min is None:
            if value < policy.battery_critical_min:
                return LocalBiologicalDecision("battery", BiologicalState.BATTERY_CRITICAL, BiologicalSeverity.CRITICAL, ("BATTERY_CRITICAL",))
            if value < policy.battery_normal_min:
                return LocalBiologicalDecision("battery", BiologicalState.BATTERY_LOW, BiologicalSeverity.DEGRADED, ("BATTERY_LOW",))
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_NORMAL, BiologicalSeverity.NORMAL)

        if value < policy.battery_degraded_min:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_CRITICAL, BiologicalSeverity.CRITICAL, ("BATTERY_CRITICAL",))
        if value < policy.battery_warning_min:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_DEGRADED, BiologicalSeverity.DEGRADED, ("BATTERY_DEGRADED",))
        if value < policy.battery_normal_min:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_LOW, BiologicalSeverity.WARNING, ("BATTERY_LOW",))
        return LocalBiologicalDecision("battery", BiologicalState.BATTERY_NORMAL, BiologicalSeverity.NORMAL)

    @staticmethod
    def _door(value: bool | None) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("door", BiologicalState.DOOR_UNKNOWN, BiologicalSeverity.DEGRADED, ("DOOR_STATE_MISSING",))
        if value:
            return LocalBiologicalDecision("door", BiologicalState.DOOR_OPEN, BiologicalSeverity.WARNING, ("BIOLOGICAL_DOOR_OPEN",))
        return LocalBiologicalDecision("door", BiologicalState.DOOR_CLOSED, BiologicalSeverity.NORMAL)

    @staticmethod
    def _weight(value: float | None) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("weight", BiologicalState.WEIGHT_UNKNOWN, BiologicalSeverity.DEGRADED, ("WEIGHT_MISSING",))
        # A single weight has no scientifically defensible severity without a baseline.
        return LocalBiologicalDecision("weight", BiologicalState.WEIGHT_RECORDED, BiologicalSeverity.NORMAL)
