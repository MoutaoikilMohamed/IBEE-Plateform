from __future__ import annotations

"""Application orchestration for the operational TOR-signal pipeline."""

from dataclasses import dataclass

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.operational_context import OperationalContextResolutionError
from app.domain.operational_decision import OperationalDecisionPolicy
from app.domain.operational_idempotency import OperationalIdempotencyStatus
from app.domain.operational_temporal import (
    LastReliableOperationalEvent,
    OperationalTemporalDecision,
    OperationalTemporalPolicy,
)
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.chirpstack_operational import ChirpStackOperationalAdapter
from app.infrastructure.iot.adapters.ttn_operational import TtnOperationalAdapter
from app.infrastructure.iot.adapters.simulator_operational import SimulatorOperationalAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.operational_context_repository import SqlOperationalContextRepository
from app.infrastructure.iot.operational_payload_validator import OperationalPayloadValidator
from app.infrastructure.iot.operational_processed_event_repository import (
    PostgresOperationalProcessedEventRepository,
)
from app.models.models import OperationalTwin, ProcessedOperationalEvent
from app.services.operational_decision_policy import OperationalDecisionPolicyService
from app.services.operational_device_hive_resolver import OperationalDeviceHiveResolver
from app.services.operational_idempotency_service import OperationalIdempotencyService
from app.services.operational_signal_admissibility_service import OperationalSignalAdmissibilityService
from app.services.operational_temporal_consistency_service import OperationalTemporalConsistencyService
from app.services.operational_twin_projection_service import OperationalTwinProjectionService


@dataclass(frozen=True)
class OperationalIngestionOutcome:
    status: str
    reason_code: str | None = None
    hive_id: int | None = None
    twin_id: int | None = None
    source_event_id: str | None = None


class OperationalIngestionService:
    """Runs the only accepted path from an external uplink to an Operational Twin."""

    def __init__(self) -> None:
        self._payload_validator = OperationalPayloadValidator()
        self._adapters = {
            "chirpstack": ChirpStackOperationalAdapter(),
            "ttn": TtnOperationalAdapter(),
            "internal_simulator": SimulatorOperationalAdapter(),
        }

    async def ingest(
        self,
        envelope: RawIoTEnvelope,
        session: AsyncSession,
    ) -> OperationalIngestionOutcome:
        try:
            decoded_payload = self._decoded_payload(envelope)
            self._payload_validator.validate(decoded_payload)
            command = self._adapter_for(envelope).to_operational_observation(envelope)
        except AdapterMappingError as exc:
            return OperationalIngestionOutcome(
                status="technical_quarantine",
                reason_code=exc.code,
                source_event_id=envelope.source_event_id,
            )

        async with session.begin():
            idempotency = await OperationalIdempotencyService(
                PostgresOperationalProcessedEventRepository(session)
            ).evaluate(command)
            if idempotency.status is OperationalIdempotencyStatus.DUPLICATE:
                return OperationalIngestionOutcome(
                    status="duplicate",
                    reason_code=idempotency.reason_code,
                    source_event_id=command.source_event_id,
                )
            if idempotency.status is OperationalIdempotencyStatus.CONFLICT:
                return OperationalIngestionOutcome(
                    status="technical_quarantine",
                    reason_code=idempotency.reason_code,
                    source_event_id=command.source_event_id,
                )

            try:
                context = await OperationalDeviceHiveResolver(
                    SqlOperationalContextRepository(session)
                ).resolve(command)
            except OperationalContextResolutionError as exc:
                await self._complete_reservation(session, idempotency.processed_event_id, "rejected")
                return OperationalIngestionOutcome(
                    status="context_rejected",
                    reason_code=exc.code,
                    source_event_id=command.source_event_id,
                )

            twin = (await session.execute(
                select(OperationalTwin).where(OperationalTwin.hive_id == context.hive.id)
            )).scalars().first()
            last_event = None
            if twin and twin.last_observed_at and twin.last_boot_id and twin.last_sequence_number is not None:
                last_event = LastReliableOperationalEvent(
                    boot_id=twin.last_boot_id,
                    sequence_number=twin.last_sequence_number,
                    observed_at=twin.last_observed_at,
                )
            temporal = OperationalTemporalConsistencyService().evaluate(
                command,
                last_event,
                OperationalTemporalPolicy(),
            )
            if temporal.decision is OperationalTemporalDecision.TEMPORAL_QUARANTINE:
                await self._complete_reservation(session, idempotency.processed_event_id, "rejected")
                return OperationalIngestionOutcome(
                    status="temporal_quarantine",
                    reason_code=temporal.reason_code,
                    hive_id=context.hive.id,
                    source_event_id=command.source_event_id,
                )
            if temporal.decision is OperationalTemporalDecision.LATE_HISTORICAL_ONLY:
                await self._complete_reservation(session, idempotency.processed_event_id, "historical_only")
                return OperationalIngestionOutcome(
                    status="historical_only",
                    reason_code=temporal.reason_code,
                    hive_id=context.hive.id,
                    source_event_id=command.source_event_id,
                )

            admissibility = OperationalSignalAdmissibilityService().evaluate(command)
            decision = OperationalDecisionPolicyService().evaluate(
                admissibility,
                OperationalDecisionPolicy(version=context.profile.version),
            )
            projection = await OperationalTwinProjectionService(session).project(
                command,
                hive_id=context.hive.id,
                device_id=context.device.id,
                operational_profile_id=context.profile.id,
                admissibility=admissibility,
                decision=decision,
            )
            await self._complete_reservation(session, idempotency.processed_event_id, "completed")
            return OperationalIngestionOutcome(
                status="projected",
                hive_id=context.hive.id,
                twin_id=projection.twin_id,
                source_event_id=command.source_event_id,
            )

    def _adapter_for(self, envelope: RawIoTEnvelope):
        adapter = self._adapters.get(envelope.source)
        if adapter is None:
            raise AdapterMappingError("UNSUPPORTED_SOURCE", f"unsupported operational source: {envelope.source}")
        return adapter

    @staticmethod
    def _decoded_payload(envelope: RawIoTEnvelope) -> dict:
        if envelope.source == "chirpstack":
            payload = envelope.payload.get("object")
        elif envelope.source == "ttn":
            uplink = envelope.payload.get("uplink_message")
            payload = uplink.get("decoded_payload") if isinstance(uplink, dict) else None
        elif envelope.source == "internal_simulator":
            payload = envelope.payload.get("object")
        else:
            payload = None
        if not isinstance(payload, dict):
            raise AdapterMappingError("INVALID_OPERATIONAL_PAYLOAD", "decoded operational payload is missing")
        return payload

    @staticmethod
    async def _complete_reservation(
        session: AsyncSession,
        processed_event_id: int | None,
        status: str,
    ) -> None:
        if processed_event_id is None:
            return
        await session.execute(
            update(ProcessedOperationalEvent)
            .where(ProcessedOperationalEvent.id == processed_event_id)
            .values(status=status)
        )
