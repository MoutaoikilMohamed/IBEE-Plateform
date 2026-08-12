from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel


class OperationalIdempotencyStatus(StrEnum):
    NEW = "new"
    DUPLICATE = "duplicate"
    CONFLICT = "conflict"


class OperationalIdempotencyDecision(BaseModel):
    """Durable reservation result for one operational observation."""

    status: OperationalIdempotencyStatus
    processed_event_id: int | None = None
    source_identity: str
    observation_identity: str
    payload_hash: str
    reason_code: str | None = None
