from __future__ import annotations

from app.core.thresholds import Thresholds
from app.domain.twin import (
    TwinConnectivityStatus,
    TwinHealthStatus,
    TwinStatePolicyResult,
)


class TwinStatePolicy:
    """Interprets reliable values; it never decides whether data is valid."""

    policy_version = "twin-policy-v1"

    def evaluate(
        self,
        metrics: dict[str, float],
        thresholds: Thresholds,
    ) -> TwinStatePolicyResult:
        critical_reasons: list[str] = []
        degraded_reasons: list[str] = []

        temperature = metrics.get("temperature_c")
        humidity = metrics.get("humidity_pct")
        battery = metrics.get("battery_v")
        sound = metrics.get("sound_level")

        if temperature is not None:
            if temperature >= thresholds.temp_urgente:
                critical_reasons.append("TEMPERATURE_CRITICAL")
            elif temperature >= thresholds.temp_attention:
                degraded_reasons.append("TEMPERATURE_ELEVATED")
        if humidity is not None:
            if humidity >= thresholds.hum_urgente:
                critical_reasons.append("HUMIDITY_CRITICAL")
            elif humidity >= thresholds.hum_attention:
                degraded_reasons.append("HUMIDITY_ELEVATED")
        if battery is not None and battery <= thresholds.battery_v:
            degraded_reasons.append("BATTERY_LOW")
        if sound is not None and sound >= thresholds.sound_level:
            degraded_reasons.append("SOUND_ELEVATED")

        if critical_reasons:
            health_status = TwinHealthStatus.CRITICAL
            reason_codes = critical_reasons + degraded_reasons
        elif degraded_reasons:
            health_status = TwinHealthStatus.DEGRADED
            reason_codes = degraded_reasons
        else:
            health_status = TwinHealthStatus.NORMAL
            reason_codes = []

        return TwinStatePolicyResult(
            health_status=health_status,
            connectivity_status=TwinConnectivityStatus.ONLINE,
            reason_codes=reason_codes,
            policy_version=self.policy_version,
        )

