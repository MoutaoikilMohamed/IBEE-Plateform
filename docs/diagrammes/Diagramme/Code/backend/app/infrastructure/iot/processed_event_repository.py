from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.models.models import ProcessedEvent


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PostgresProcessedEventRepository:
    """PostgreSQL implementation of the idempotency reservation port.

    The caller owns the transaction and decides when to commit or roll back.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def try_reserve(
        self,
        identity_key: str,
        payload_hash: str,
    ) -> IdempotencyDecision:
        reservation = (
            insert(ProcessedEvent)
            .values(
                identity_key=identity_key,
                payload_hash=payload_hash,
                status="pending",
                duplicate_count=0,
                first_received_at=_utcnow(),
                last_received_at=_utcnow(),
            )
            .on_conflict_do_nothing(index_elements=[ProcessedEvent.identity_key])
            .returning(ProcessedEvent.id)
        )
        inserted_id = (await self._session.execute(reservation)).scalar_one_or_none()

        if inserted_id is not None:
            return IdempotencyDecision(
                status=IdempotencyStatus.NEW,
                processed_event_id=inserted_id,
                identity_key=identity_key,
                payload_hash=payload_hash,
            )

        existing = (
            await self._session.execute(
                select(ProcessedEvent).where(ProcessedEvent.identity_key == identity_key)
            )
        ).scalar_one_or_none()
        if existing is None:
            raise RuntimeError("processed event conflict without a persisted record")

        if existing.payload_hash != payload_hash:
            return IdempotencyDecision(
                status=IdempotencyStatus.CONFLICT,
                processed_event_id=existing.id,
                identity_key=identity_key,
                payload_hash=payload_hash,
                reason_code="EVENT_ID_PAYLOAD_CONFLICT",
            )

        await self._session.execute(
            update(ProcessedEvent)
            .where(ProcessedEvent.id == existing.id)
            .values(
                duplicate_count=ProcessedEvent.duplicate_count + 1,
                last_received_at=_utcnow(),
            )
        )
        return IdempotencyDecision(
            status=IdempotencyStatus.DUPLICATE,
            processed_event_id=existing.id,
            identity_key=identity_key,
            payload_hash=payload_hash,
        )

    async def mark_completed(
        self,
        processed_event_id: int,
        validation_decision: str,
    ) -> None:
        await self._session.execute(
            update(ProcessedEvent)
            .where(ProcessedEvent.id == processed_event_id)
            .values(
                status="completed",
                validation_decision=validation_decision,
            )
        )
