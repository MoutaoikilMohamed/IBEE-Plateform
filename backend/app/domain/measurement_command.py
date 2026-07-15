from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, model_validator


MeasurementSource = Literal["chirpstack", "mqtt", "simulator"]


class MeasurementCommand(BaseModel):
    """Canonical measurement ready for the validation and business pipeline."""

    model_config = ConfigDict(extra="forbid")

    device_eui: str
    source: MeasurementSource
    observed_at: datetime
    received_at: datetime
    correlation_id: str
    source_event_id: str | None = None
    temperature_c: float | None = None
    humidity_pct: float | None = None
    sound_level: int | None = None
    door_open: bool | None = None
    weight_kg: float | None = None
    gps_lat: float | None = None
    gps_lng: float | None = None
    battery_v: float | None = None
    rssi: float | None = None
    snr: float | None = None

    @model_validator(mode="after")
    def has_at_least_one_sensor_value(self) -> "MeasurementCommand":
        sensor_values = (
            self.temperature_c,
            self.humidity_pct,
            self.sound_level,
            self.door_open,
            self.weight_kg,
            self.gps_lat,
            self.gps_lng,
            self.battery_v,
        )
        if all(value is None for value in sensor_values):
            raise ValueError("at least one sensor value is required")
        return self
