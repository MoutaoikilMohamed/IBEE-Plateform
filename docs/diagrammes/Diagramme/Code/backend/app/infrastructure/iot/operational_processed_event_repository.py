from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.operational_idempotency import (
    OperationalIdempotencyDecision,
    OperationalIdempotencyStatus,
)
from app.models.models import ProcessedOperationalEvent


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PostgresOperationalProcessedEventRepository:
    """PostgreSQL reservation of both delivery and observation identities."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def try_reserve(
        self,
        source_identity: str,
        observation_identity: str,
        payload_hash: str,
    ) -> OperationalIdempotencyDecision:
        reservation = (
            insert(ProcessedOperationalEvent)
            .values(
                source_identity=source_identity,
                observation_identity=observation_identity,
                payload_hash=payload_hash,
                status="pending",
                duplicate_count=0,
                first_received_at=_utcnow(),
                last_received_at=_utcnow(),
            )
            .on_conflict_do_nothing()
            .returning(ProcessedOperationalEvent.id)
        )
        inserted_id = (await self._session.execute(reservation)).scalar_one_or_none()
        if inserted_id is not None:
            return OperationalIdempotencyDecision(
                status=OperationalIdempotencyStatus.NEW,
                processed_event_id=inserted_id,
                source_identity=source_identity,
                observation_identity=observation_identity,
                payload_hash=payload_hash,
            )

        matches = (
            await self._session.execute(
                select(ProcessedOperationalEvent)
                .where(
                    or_(
                        ProcessedOperationalEvent.source_identity == source_identity,
                        ProcessedOperationalEvent.observation_identity == observation_identity,
                    )
                )
                .with_for_update()
            )
        ).scalars().all()

        if len(matches) != 1:
            return OperationalIdempotencyDecision(
                status=OperationalIdempotencyStatus.CONFLICT,
                source_identity=source_identity,
                observation_identity=observation_identity,
                payload_hash=payload_hash,
                reason_code="IDENTITY_COLLISION",
            )

        existing = matches[0]
        source_matches = existing.source_identity == source_identity
        observation_matches = existing.observation_identity == observation_identity

        if source_matches and not observation_matches:
            return self._conflict(
                existing.id,
                source_identity,
                observation_identity,
                payload_hash,
                "SOURCE_ID_OBSERVATION_CONFLICT",
            )

        if observation_matches and not source_matches:
            if existing.payload_hash != payload_hash:
                return self._conflict(
                    existing.id,
                    source_identity,
                    observation_identity,
                    payload_hash,
                    "OBSERVATION_ID_PAYLOAD_CONFLICT",
                )
            await self._mark_duplicate(existing.id)
            return OperationalIdempotencyDecision(
                status=OperationalIdempotencyStatus.DUPLICATE,
                processed_event_id=existing.id,
                source_identity=source_identity,
                observation_identity=observation_identity,
                payload_hash=payload_hash,
                reason_code="CROSS_SOURCE_DUPLICATE",
            )

        if existing.payload_hash != payload_hash:
            return self._conflict(
                existing.id,
                source_identity,
                observation_identity,
                payload_hash,
                "SOURCE_ID_PAYLOAD_CONFLICT",
            )

        await self._mark_duplicate(existing.id)
        return OperationalIdempotencyDecision(
            status=OperationalIdempotencyStatus.DUPLICATE,
            processed_event_id=existing.id,
            source_identity=source_identity,
            observation_identity=observation_identity,
            payload_hash=payload_hash,
            reason_code="SOURCE_DELIVERY_DUPLICATE",
        )

    async def _mark_duplicate(self, processed_event_id: int) -> None:
        await self._session.execute(
            update(ProcessedOperationalEvent)
            .where(ProcessedOperationalEvent.id == processed_event_id)
            .values(
                duplicate_count=ProcessedOperationalEvent.duplicate_count + 1,
                last_received_at=_utcnow(),
            )
        )

    @staticmethod
    def _conflict(
        processed_event_id: int,
        source_identity: str,
        observation_identity: str,
        payload_hash: str,
        reason_code: str,
    ) -> OperationalIdempotencyDecision:
        return OperationalIdempotencyDecision(
            status=OperationalIdempotencyStatus.CONFLICT,
            processed_event_id=processed_event_id,
            source_identity=source_identity,
            observation_identity=observation_identity,
            payload_hash=payload_hash,
            reason_code=reason_code,
        )
