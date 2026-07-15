from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field


IoTSource = Literal["chirpstack", "mqtt", "simulator"]
IngestionTransport = Literal["kafka", "webhook", "mqtt", "simulator", "unknown"]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RawIoTEnvelope(BaseModel):
    """Untouched message received from an external IoT source."""

    model_config = ConfigDict(extra="forbid")

    source: IoTSource
    payload: dict[str, Any]
    transport: IngestionTransport = "unknown"
    received_at: datetime = Field(default_factory=utcnow)
    correlation_id: str = Field(default_factory=lambda: str(uuid4()))
    event_type: str | None = None
    schema_version: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
