from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand
from app.models.models import ProcessedEvent
from app.services.idempotency_service import IdempotencyService


class IdempotencyProbe:
    """Evaluate event identity without reserving or updating processed_events."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def evaluate(self, command: MeasurementCommand) -> IdempotencyDecision:
        identity_key = IdempotencyService.build_identity_key(command)
        if identity_key is None:
            return IdempotencyDecision(
                status=IdempotencyStatus.NOT_APPLICABLE,
                reason_code="STRONG_IDENTITY_UNAVAILABLE",
            )

        payload_hash = IdempotencyService.build_payload_hash(command)
        existing = (
            await self._session.execute(
                select(ProcessedEvent).where(
                    ProcessedEvent.identity_key == identity_key
                )
            )
        ).scalars().first()

        if existing is None:
            return IdempotencyDecision(
                status=IdempotencyStatus.NEW,
                identity_key=identity_key,
                payload_hash=payload_hash,
                reason_code="SANDBOX_NO_RESERVATION",
            )

        if existing.payload_hash == payload_hash:
            return IdempotencyDecision(
                status=IdempotencyStatus.DUPLICATE,
                processed_event_id=existing.id,
                identity_key=identity_key,
                payload_hash=payload_hash,
                reason_code="EVENT_ALREADY_PROCESSED",
            )

        return IdempotencyDecision(
            status=IdempotencyStatus.CONFLICT,
            processed_event_id=existing.id,
            identity_key=identity_key,
            payload_hash=payload_hash,
            reason_code="EVENT_ID_PAYLOAD_CONFLICT",
        )
