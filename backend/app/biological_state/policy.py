from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum, StrEnum

from app.biological_state.command import BiologicalObservationCommand


class BiologicalSeverity(IntEnum):
    NORMAL = 0
    DEGRADED = 1
    WARNING = 2
    CRITICAL = 3


class BiologicalState(StrEnum):
    TEMPERATURE_UNKNOWN = "TEMPERATURE_UNKNOWN"
    TEMPERATURE_NORMAL = "TEMPERATURE_NORMAL"
    TEMPERATURE_ATTENTION = "TEMPERATURE_ATTENTION"
    TEMPERATURE_CRITICAL = "TEMPERATURE_CRITICAL"
    HUMIDITY_UNKNOWN = "HUMIDITY_UNKNOWN"
    HUMIDITY_NORMAL = "HUMIDITY_NORMAL"
    HUMIDITY_ATTENTION = "HUMIDITY_ATTENTION"
    HUMIDITY_CRITICAL = "HUMIDITY_CRITICAL"
    BATTERY_UNKNOWN = "BATTERY_UNKNOWN"
    BATTERY_NORMAL = "BATTERY_NORMAL"
    BATTERY_LOW = "BATTERY_LOW"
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
    temperature_critical_min: float = 25.0
    temperature_critical_max: float = 40.0
    humidity_normal_min: float = 40.0
    humidity_normal_max: float = 75.0
    humidity_critical_min: float = 30.0
    humidity_critical_max: float = 85.0
    battery_normal_min: float = 3.5
    battery_critical_min: float = 3.1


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
        if value < policy.temperature_critical_min or value > policy.temperature_critical_max:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_CRITICAL, BiologicalSeverity.CRITICAL, ("TEMPERATURE_OUTSIDE_CRITICAL_RANGE",))
        if value < policy.temperature_normal_min or value > policy.temperature_normal_max:
            return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_ATTENTION, BiologicalSeverity.WARNING, ("TEMPERATURE_OUTSIDE_NORMAL_RANGE",))
        return LocalBiologicalDecision("temperature", BiologicalState.TEMPERATURE_NORMAL, BiologicalSeverity.NORMAL)

    @staticmethod
    def _humidity(value: float | None, policy: BiologicalDecisionPolicy) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_UNKNOWN, BiologicalSeverity.DEGRADED, ("HUMIDITY_MISSING",))
        if value < policy.humidity_critical_min or value > policy.humidity_critical_max:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_CRITICAL, BiologicalSeverity.CRITICAL, ("HUMIDITY_OUTSIDE_CRITICAL_RANGE",))
        if value < policy.humidity_normal_min or value > policy.humidity_normal_max:
            return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_ATTENTION, BiologicalSeverity.WARNING, ("HUMIDITY_OUTSIDE_NORMAL_RANGE",))
        return LocalBiologicalDecision("humidity", BiologicalState.HUMIDITY_NORMAL, BiologicalSeverity.NORMAL)

    @staticmethod
    def _battery(value: float | None, policy: BiologicalDecisionPolicy) -> LocalBiologicalDecision:
        if value is None:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_UNKNOWN, BiologicalSeverity.DEGRADED, ("BATTERY_MISSING",))
        if value < policy.battery_critical_min:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_CRITICAL, BiologicalSeverity.CRITICAL, ("BATTERY_CRITICAL",))
        if value < policy.battery_normal_min:
            return LocalBiologicalDecision("battery", BiologicalState.BATTERY_LOW, BiologicalSeverity.DEGRADED, ("BATTERY_LOW",))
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
