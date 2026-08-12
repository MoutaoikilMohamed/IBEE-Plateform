from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, model_validator


OperationalSignalType = Literal[
    "HIVE_AT_REFERENCE",
    "LID_CLOSED",
    "MAIN_POWER_PRESENT",
    "BACKUP_POWER_AVAILABLE",
    "INSIDE_GEOFENCE",
]
AcquisitionStatus = Literal["OK", "DISCONNECTED", "FAULT", "DEFAULTED", "UNKNOWN"]


class OperationalSignal(BaseModel):
    """One diagnostic TOR signal observed during an ESP acquisition cycle."""

    model_config = ConfigDict(extra="forbid")

    signal_type: OperationalSignalType
    value: bool | None
    acquisition_status: AcquisitionStatus
    diagnostic_code: str | None = None


class RadioContext(BaseModel):
    """Non-business LoRaWAN reception data provided by ChirpStack."""

    model_config = ConfigDict(extra="forbid")

    rssi: float | None = None
    snr: float | None = None
    gateway_id: str | None = None


class OperationalObservationCommand(BaseModel):
    """Canonical operational observation, ready for idempotence and state evaluation."""

    model_config = ConfigDict(extra="forbid")

    device_eui: str
    source: Literal["chirpstack", "ttn", "internal_simulator"]
    source_event_id: str
    observed_at: datetime
    broker_enqueued_at: datetime | None = None
    received_at: datetime
    sequence_number: int
    boot_id: str
    firmware_version: str
    signals: list[OperationalSignal]
    radio_context: RadioContext
    correlation_id: str

    @model_validator(mode="after")
    def contains_each_operational_signal_once(self) -> "OperationalObservationCommand":
        signal_types = [signal.signal_type for signal in self.signals]
        if len(signal_types) != len(set(signal_types)):
            raise ValueError("each operational signal must appear only once")
        return self
