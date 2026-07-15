from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator


TwinScenario = Literal[
    "normal",
    "temperature_high",
    "humidity_high",
    "weight_drop",
    "out_of_order",
    "physical_invalid",
    "battery_low",
    "custom",
]


class TwinSimulationValues(BaseModel):
    temperature_c: float | None = None
    humidity_pct: float | None = None
    weight_kg: float | None = None
    battery_v: float | None = None
    sound_level: int | None = None
    door_open: bool | None = None

    @model_validator(mode="after")
    def require_one_metric(self) -> "TwinSimulationValues":
        if all(value is None for value in self.model_dump().values()):
            raise ValueError("Au moins une valeur simulée est obligatoire")
        return self


class TwinSimulationRequest(BaseModel):
    scenario: TwinScenario
    elapsed_minutes: int = Field(ge=-1440, le=10080)
    values: TwinSimulationValues

