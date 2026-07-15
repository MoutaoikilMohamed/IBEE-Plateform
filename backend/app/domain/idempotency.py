from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel


class IdempotencyStatus(StrEnum):
    NEW = "new"
    DUPLICATE = "duplicate"
    CONFLICT = "conflict"
    NOT_APPLICABLE = "not_applicable"


class IdempotencyDecision(BaseModel):
    """Result of attempting to reserve an incoming event identity."""

    status: IdempotencyStatus
    processed_event_id: int | None = None
    identity_key: str | None = None
    payload_hash: str | None = None
    reason_code: str | None = None
