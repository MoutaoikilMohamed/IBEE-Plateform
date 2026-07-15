from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, model_validator


class _ExternalPayload(BaseModel):
    """Base schema that accepts fields added by external providers."""

    model_config = ConfigDict(extra="allow")


class _ChirpStackDeviceInfo(_ExternalPayload):
    devEui: str


class ChirpStackUplinkV4(_ExternalPayload):
    """Minimum contract required from a ChirpStack v4 uplink event."""

    deviceInfo: _ChirpStackDeviceInfo | None = None
    devEui: str | None = None
    time: str | None = None
    object: dict[str, Any] | None = None
    data: str | None = None
    rxInfo: list[dict[str, Any]] | None = None
    deduplicationId: str | None = None

    @model_validator(mode="after")
    def has_device_and_sensor_payload(self) -> "ChirpStackUplinkV4":
        if self.deviceInfo is None and not self.devEui:
            raise ValueError("deviceInfo.devEui or devEui is required")
        if self.object is None and not self.data:
            raise ValueError("object or data is required")
        return self


class MqttMeasurementV1(_ExternalPayload):
    """Minimum contract for a custom JSON message carried by MQTT."""

    device_eui: str | None = None
    dev_eui: str | None = None
    deviceId: str | None = None
    timestamp: str | None = None
    observed_at: str | None = None
    measurements: dict[str, Any] | None = None
    message_id: str | None = None

    @model_validator(mode="after")
    def has_device_identifier(self) -> "MqttMeasurementV1":
        if not any((self.device_eui, self.dev_eui, self.deviceId)):
            raise ValueError("device_eui, dev_eui or deviceId is required")
        return self


class SimulatorMeasurementV1(_ExternalPayload):
    """Minimum contract for internal measurement simulation requests."""

    device_eui: str | None = None
    dev_eui: str | None = None
    devEui: str | None = None
    observed_at: str | None = None
    time: str | None = None
    measurements: dict[str, Any] | None = None
    event_id: str | None = None

    @model_validator(mode="after")
    def has_device_identifier(self) -> "SimulatorMeasurementV1":
        if not any((self.device_eui, self.dev_eui, self.devEui)):
            raise ValueError("device_eui, dev_eui or devEui is required")
        return self
