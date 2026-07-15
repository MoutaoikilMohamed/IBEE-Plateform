from app.core.thresholds import Thresholds
from app.domain.twin import TwinConnectivityStatus, TwinHealthStatus
from app.services.twin_state_policy import TwinStatePolicy


THRESHOLDS = Thresholds(
    temp_attention=35.0,
    temp_urgente=40.0,
    hum_attention=70.0,
    hum_urgente=80.0,
    battery_v=3.5,
    sound_level=80,
)


def test_twin_policy_marks_normal_metrics_as_normal_and_online() -> None:
    result = TwinStatePolicy().evaluate(
        {"temperature_c": 29.0, "humidity_pct": 60.0, "battery_v": 4.0},
        THRESHOLDS,
    )

    assert result.health_status == TwinHealthStatus.NORMAL
    assert result.connectivity_status == TwinConnectivityStatus.ONLINE


def test_twin_policy_marks_a_physical_but_dangerous_temperature_as_critical() -> None:
    result = TwinStatePolicy().evaluate({"temperature_c": 46.0}, THRESHOLDS)

    assert result.health_status == TwinHealthStatus.CRITICAL
    assert "TEMPERATURE_CRITICAL" in result.reason_codes


def test_twin_policy_marks_low_battery_as_degraded() -> None:
    result = TwinStatePolicy().evaluate({"battery_v": 3.4}, THRESHOLDS)

    assert result.health_status == TwinHealthStatus.DEGRADED
    assert "BATTERY_LOW" in result.reason_codes
