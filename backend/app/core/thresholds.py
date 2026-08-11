"""Resolution of versioned biological measurement ranges.

Each metric uses continuous bands.  For high values (temperature, humidity,
sound and weight loss), the three stored limits are the upper bounds of
NORMAL, WARNING and DEGRADED.  For battery, which is risky when it decreases,
they are the lower bounds of NORMAL, WARNING and DEGRADED.

The legacy properties remain available while existing callers migrate.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import HiveThreshold


def _pick(value: Optional[float], default: float) -> float:
    return value if value is not None else default


def _high_band(
    row: HiveThreshold,
    *,
    normal_field: str,
    warning_field: str,
    degraded_field: str,
    legacy_normal: str,
    legacy_critical: str,
    defaults: tuple[float, float, float],
) -> tuple[float, float, float]:
    """Read a rising-risk band and preserve a monotonic order."""
    normal = _pick(getattr(row, normal_field, None), _pick(getattr(row, legacy_normal, None), defaults[0]))
    warning = _pick(getattr(row, warning_field, None), defaults[1])
    degraded = _pick(getattr(row, degraded_field, None), _pick(getattr(row, legacy_critical, None), defaults[2]))
    return normal, max(normal, warning), max(normal, warning, degraded)


def _low_band(row: HiveThreshold) -> tuple[float, float, float]:
    """Read the battery band; its risk increases when the voltage decreases."""
    normal = _pick(getattr(row, "battery_normal_min", None), GLOBAL_DEFAULTS.battery_normal_min)
    warning = _pick(getattr(row, "battery_warning_min", None), GLOBAL_DEFAULTS.battery_warning_min)
    degraded = _pick(
        getattr(row, "battery_degraded_min", None),
        _pick(getattr(row, "battery_v", None), GLOBAL_DEFAULTS.battery_degraded_min),
    )
    return tuple(sorted((normal, warning, degraded), reverse=True))


@dataclass(frozen=True)
class Thresholds:
    temp_normal_max: float
    temp_warning_max: float
    temp_degraded_max: float
    hum_normal_max: float
    hum_warning_max: float
    hum_degraded_max: float
    battery_normal_min: float
    battery_warning_min: float
    battery_degraded_min: float
    sound_normal_max: float
    sound_warning_max: float
    sound_degraded_max: float
    weight_normal_max: float
    weight_warning_max: float
    weight_degraded_max: float

    # Compatibility aliases for the earlier two-level policy.
    @property
    def temp_attention(self) -> float:
        return self.temp_normal_max

    @property
    def temp_urgente(self) -> float:
        return self.temp_degraded_max

    @property
    def hum_attention(self) -> float:
        return self.hum_normal_max

    @property
    def hum_urgente(self) -> float:
        return self.hum_degraded_max

    @property
    def battery_v(self) -> float:
        return self.battery_degraded_min

    @property
    def sound_level(self) -> int:
        return round(self.sound_normal_max)

    @property
    def weight_drop_kg(self) -> float:
        return self.weight_normal_max


GLOBAL_DEFAULTS = Thresholds(
    temp_normal_max=35.0,
    temp_warning_max=38.0,
    temp_degraded_max=40.0,
    hum_normal_max=70.0,
    hum_warning_max=75.0,
    hum_degraded_max=80.0,
    battery_normal_min=3.8,
    battery_warning_min=3.6,
    battery_degraded_min=3.4,
    sound_normal_max=70.0,
    sound_warning_max=80.0,
    sound_degraded_max=90.0,
    weight_normal_max=1.0,
    weight_warning_max=2.0,
    weight_degraded_max=3.0,
)


def _from_row(row: HiveThreshold) -> Thresholds:
    temp = _high_band(
        row,
        normal_field="temp_normal_max",
        warning_field="temp_warning_max",
        degraded_field="temp_degraded_max",
        legacy_normal="temp_attention",
        legacy_critical="temp_urgente",
        defaults=(
            GLOBAL_DEFAULTS.temp_normal_max,
            GLOBAL_DEFAULTS.temp_warning_max,
            GLOBAL_DEFAULTS.temp_degraded_max,
        ),
    )
    humidity = _high_band(
        row,
        normal_field="hum_normal_max",
        warning_field="hum_warning_max",
        degraded_field="hum_degraded_max",
        legacy_normal="hum_attention",
        legacy_critical="hum_urgente",
        defaults=(
            GLOBAL_DEFAULTS.hum_normal_max,
            GLOBAL_DEFAULTS.hum_warning_max,
            GLOBAL_DEFAULTS.hum_degraded_max,
        ),
    )
    sound = _high_band(
        row,
        normal_field="sound_normal_max",
        warning_field="sound_warning_max",
        degraded_field="sound_degraded_max",
        legacy_normal="sound_level",
        legacy_critical="sound_level",
        defaults=(
            GLOBAL_DEFAULTS.sound_normal_max,
            GLOBAL_DEFAULTS.sound_warning_max,
            GLOBAL_DEFAULTS.sound_degraded_max,
        ),
    )
    weight = _high_band(
        row,
        normal_field="weight_normal_max",
        warning_field="weight_warning_max",
        degraded_field="weight_degraded_max",
        legacy_normal="weight_drop_kg",
        legacy_critical="weight_drop_kg",
        defaults=(
            GLOBAL_DEFAULTS.weight_normal_max,
            GLOBAL_DEFAULTS.weight_warning_max,
            GLOBAL_DEFAULTS.weight_degraded_max,
        ),
    )
    battery = _low_band(row)
    return Thresholds(
        temp_normal_max=temp[0], temp_warning_max=temp[1], temp_degraded_max=temp[2],
        hum_normal_max=humidity[0], hum_warning_max=humidity[1], hum_degraded_max=humidity[2],
        battery_normal_min=battery[0], battery_warning_min=battery[1], battery_degraded_min=battery[2],
        sound_normal_max=sound[0], sound_warning_max=sound[1], sound_degraded_max=sound[2],
        weight_normal_max=weight[0], weight_warning_max=weight[1], weight_degraded_max=weight[2],
    )


async def get_thresholds(session: AsyncSession, hive_id: int) -> Thresholds:
    row = (await session.execute(
        select(HiveThreshold).where(HiveThreshold.hive_id == hive_id)
    )).scalars().first()
    return GLOBAL_DEFAULTS if row is None else _from_row(row)


def get_thresholds_sync(row: Optional[HiveThreshold]) -> Thresholds:
    return GLOBAL_DEFAULTS if row is None else _from_row(row)
