from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field


IoTSource = Literal[
    "chirpstack",
    "ttn",
    "internal_simulator",
    "unknown",
]

IngestionTransport = Literal[
    "http_webhook",
    "kafka",
    "mqtt",
    "internal_call",
    "unknown",
]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RawIoTEnvelope(BaseModel):
    """
    Technical envelope created at the I-BEE ingestion boundary.

    It contains the decoded external payload and the reception context,
    before contract validation and domain adaptation.
    """

    model_config = ConfigDict(extra="forbid")

    # Unique identifier for this technical reception.
    envelope_id: UUID = Field(default_factory=uuid4)

    # Logical origin and delivery mechanism.
    source: IoTSource
    transport: IngestionTransport

    # Stable identifier supplied or derived from the source.
    # Used later by the idempotency service.
    source_event_id: str | None = None

    # Context propagated through the complete processing flow.
    correlation_id: str = Field(
        default_factory=lambda: str(uuid4())
    )

    # Time at which I-BEE accepted the event at its ingestion boundary.
    ingress_received_at: datetime = Field(default_factory=utcnow)

    # Kafka broker timestamp when the transport can provide it.
    broker_enqueued_at: datetime | None = None

    # External decoded message, before canonical adaptation.
    payload: dict[str, Any]

    # Technical declarations, not validated business conclusions.
    event_type: str | None = None
    schema_id: str | None = None
    declared_schema_version: str | None = None

    # Transport-specific context only.
    metadata: dict[str, Any] = Field(default_factory=dict)
