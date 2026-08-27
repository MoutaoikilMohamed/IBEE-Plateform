from __future__ import annotations

from app.core.thresholds import Thresholds
from app.domain.twin import (
    TwinConnectivityStatus,
    TwinHealthStatus,
    TwinStatePolicyResult,
)


class TwinStatePolicy:
    """Interprets reliable values; it never decides whether data is valid."""

    policy_version = "twin-policy-v2"
    
    def evaluate(
        self,
        metrics: dict[str, float],
        thresholds: Thresholds,
    ) -> TwinStatePolicyResult:
        critical_reasons: list[str] = []
        degraded_reasons: list[str] = []
        warning_reasons: list[str] = []

        temperature = metrics.get("temperature_c")
        humidity = metrics.get("humidity_pct")
        battery = metrics.get("battery_v")
        sound = metrics.get("sound_level")
        weight_loss = metrics.get("weight_loss_kg")

        if temperature is not None:
            if temperature >= thresholds.temp_degraded_max:
                critical_reasons.append("TEMPERATURE_CRITICAL")
            elif temperature >= thresholds.temp_warning_max:
                degraded_reasons.append("TEMPERATURE_DEGRADED")
            elif temperature >= thresholds.temp_normal_max:
                warning_reasons.append("TEMPERATURE_WARNING")
        if humidity is not None:
            if humidity >= thresholds.hum_degraded_max:
                critical_reasons.append("HUMIDITY_CRITICAL")
            elif humidity >= thresholds.hum_warning_max:
                degraded_reasons.append("HUMIDITY_DEGRADED")
            elif humidity >= thresholds.hum_normal_max:
                warning_reasons.append("HUMIDITY_WARNING")
        if battery is not None:
            if battery < thresholds.battery_degraded_min:
                critical_reasons.append("BATTERY_CRITICAL")
            elif battery < thresholds.battery_warning_min:
                degraded_reasons.append("BATTERY_DEGRADED")
            elif battery < thresholds.battery_normal_min:
                warning_reasons.append("BATTERY_WARNING")
        if sound is not None:
            if sound >= thresholds.sound_degraded_max:
                critical_reasons.append("SOUND_CRITICAL")
            elif sound >= thresholds.sound_warning_max:
                degraded_reasons.append("SOUND_DEGRADED")
            elif sound >= thresholds.sound_normal_max:
                warning_reasons.append("SOUND_WARNING")

        if weight_loss is not None:
            if weight_loss >= thresholds.weight_degraded_max:
                critical_reasons.append("WEIGHT_LOSS_CRITICAL")
            elif weight_loss >= thresholds.weight_warning_max:
                degraded_reasons.append("WEIGHT_LOSS_DEGRADED")
            elif weight_loss >= thresholds.weight_normal_max:
                warning_reasons.append("WEIGHT_LOSS_WARNING")

        if critical_reasons:
            health_status = TwinHealthStatus.CRITICAL
            reason_codes = critical_reasons + degraded_reasons + warning_reasons
        elif degraded_reasons:
            health_status = TwinHealthStatus.DEGRADED
            reason_codes = degraded_reasons + warning_reasons
        elif warning_reasons:
            health_status = TwinHealthStatus.WARNING
            reason_codes = warning_reasons
        else:
            health_status = TwinHealthStatus.NORMAL
            reason_codes = []

        return TwinStatePolicyResult(
            health_status=health_status,
            connectivity_status=TwinConnectivityStatus.ONLINE,
            reason_codes=reason_codes,
            policy_version=self.policy_version,
        )
