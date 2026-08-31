from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BiologicalMeasurements(BaseModel):
    """Canonical measurements used by the isolated biological laboratory."""

    model_config = ConfigDict(extra="forbid")

    temperature_c: float | None = None
    humidity_pct: float | None = Field(default=None, ge=0, le=100)
    weight_kg: float | None = Field(default=None, ge=0)
    gps_lat: float | None = Field(default=None, ge=-90, le=90)
    gps_lng: float | None = Field(default=None, ge=-180, le=180)
    battery_v: float | None = Field(default=None, ge=0)
    door_open: bool | None = None
    sound_level: float | None = Field(default=None, ge=0)


class BiologicalObservationCommand(BaseModel):
    """Source-neutral biological observation, deliberately separate from TOR state."""

    model_config = ConfigDict(extra="forbid")

    device_eui: str
    source: Literal["chirpstack", "ttn", "internal_simulator"]
    source_event_id: str
    observed_at: datetime
    received_at: datetime
    measurements: BiologicalMeasurements
    correlation_id: str
