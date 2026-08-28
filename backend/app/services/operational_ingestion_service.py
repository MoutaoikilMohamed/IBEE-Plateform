from __future__ import annotations

"""Application orchestration for the operational TOR-signal pipeline."""

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.operational_context import OperationalContextResolutionError
from app.domain.operational_decision import OperationalDecisionPolicy
from app.domain.operational_idempotency import OperationalIdempotencyStatus
from app.domain.operational_temporal import (
    LastReliableOperationalEvent,
    OperationalTemporalEvaluation,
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
from app.observability.metrics import (
    observe_decision_duration_seconds,
    observe_end_to_end_latency_seconds,
    observe_event_age_seconds,
    observe_pipeline_processing_duration_seconds,
    observe_shadow_projection_duration_seconds,
    observe_transport_wait_seconds,
    record_adapter_mapping,
    record_contract_validation,
    record_context_resolution,
    record_decision,
    record_event_consumed,
    record_event_freshness,
    record_event_order,
    record_future_timestamp,
    record_persistence,
    record_rejection,
    record_signal_admissibility,
    record_shadow_projection,
    record_temporal_classification,
    record_trust_check,
)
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
        skip_idempotency: bool = False,
        skip_temporal: bool = False,
    ) -> OperationalIngestionOutcome:
        record_event_consumed(envelope.source)
        try:
            outcome = await self._ingest(envelope, session, skip_idempotency=skip_idempotency, skip_temporal=skip_temporal)
        except Exception:
            record_persistence("failure")
            raise
        if outcome.status == "projected":
            record_persistence("success")
            record_shadow_projection("success")
        return outcome

    async def _ingest(
        self,
        envelope: RawIoTEnvelope,
        session: AsyncSession,
        skip_idempotency: bool = False,
        skip_temporal: bool = False,
    ) -> OperationalIngestionOutcome:
        try:
            decoded_payload = self._decoded_payload(envelope)
            self._payload_validator.validate(decoded_payload)
        except AdapterMappingError as exc:
            record_contract_validation("invalid")
            record_rejection("contract")
            return OperationalIngestionOutcome(
                status="technical_quarantine",
                reason_code=exc.code,
                source_event_id=envelope.source_event_id,
            )
        record_contract_validation("valid")
        try:
            command = self._adapter_for(envelope).to_operational_observation(envelope)
        except AdapterMappingError as exc:
            record_adapter_mapping("invalid")
            record_rejection("contract")
            return OperationalIngestionOutcome(
                status="technical_quarantine",
                reason_code=exc.code,
                source_event_id=envelope.source_event_id,
            )
        record_adapter_mapping("valid")

        async with session.begin():
            idempotency = None
            if not skip_idempotency:
                idempotency = await OperationalIdempotencyService(
                    PostgresOperationalProcessedEventRepository(session)
                ).evaluate(command)
            if idempotency is not None and idempotency.status is OperationalIdempotencyStatus.DUPLICATE:
                record_trust_check(self._trust_result_for_duplicate(idempotency.reason_code))
                return OperationalIngestionOutcome(
                    status="duplicate",
                    reason_code=idempotency.reason_code,
                    source_event_id=command.source_event_id,
                )
            if idempotency is not None and idempotency.status is OperationalIdempotencyStatus.CONFLICT:
                record_trust_check("conflict")
                record_rejection("trust")
                return OperationalIngestionOutcome(
                    status="technical_quarantine",
                    reason_code=idempotency.reason_code,
                    source_event_id=command.source_event_id,
                )
            record_trust_check("skipped" if skip_idempotency else "new")

            try:
                context = await OperationalDeviceHiveResolver(
                    SqlOperationalContextRepository(session)
                ).resolve(command)
            except OperationalContextResolutionError as exc:
                await self._complete_reservation(session, idempotency.processed_event_id if idempotency is not None else None, "rejected")
                record_context_resolution(
                    "unresolved",
                    self._context_metric_reason(exc.code),
                )
                record_rejection("context")
                return OperationalIngestionOutcome(
                    status="context_rejected",
                    reason_code=exc.code,
                    source_event_id=command.source_event_id,
                )

            record_context_resolution("resolved")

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
            temporal = (OperationalTemporalEvaluation(OperationalTemporalDecision.TEMPORALLY_ACCEPTED) if skip_temporal else OperationalTemporalConsistencyService().evaluate(command, last_event, OperationalTemporalPolicy()))
            observe_event_age_seconds((command.received_at - command.observed_at).total_seconds())
            if command.broker_enqueued_at is not None:
                observe_transport_wait_seconds(
                    (command.received_at - command.broker_enqueued_at).total_seconds()
                )
            record_temporal_classification(self._temporal_metric_status(temporal))
            self._record_temporal_quality_metrics(temporal)
            if temporal.decision is OperationalTemporalDecision.TEMPORAL_QUARANTINE:
                await self._complete_reservation(session, idempotency.processed_event_id if idempotency is not None else None, "rejected")
                record_rejection("temporal")
                return OperationalIngestionOutcome(
                    status="temporal_quarantine",
                    reason_code=temporal.reason_code,
                    hive_id=context.hive.id,
                    source_event_id=command.source_event_id,
                )
            if temporal.decision is OperationalTemporalDecision.LATE_HISTORICAL_ONLY:
                await self._complete_reservation(session, idempotency.processed_event_id if idempotency is not None else None, "historical_only")
                return OperationalIngestionOutcome(
                    status="historical_only",
                    reason_code=temporal.reason_code,
                    hive_id=context.hive.id,
                    source_event_id=command.source_event_id,
                )

            admissibility = OperationalSignalAdmissibilityService().evaluate(command)
            for result in admissibility.results:
                if result.admissible:
                    record_signal_admissibility("admissible")
                elif result.acquisition_status != "UNKNOWN":
                    record_signal_admissibility("unavailable")
            decision = OperationalDecisionPolicyService().evaluate(
                admissibility,
                OperationalDecisionPolicy(version=context.profile.version),
            )
            decided_at = datetime.now(timezone.utc)
            observe_decision_duration_seconds((decided_at - command.received_at).total_seconds())
            record_decision(decision.global_severity.name)

            try:
                projection = await OperationalTwinProjectionService(session).project(
                    command,
                    hive_id=context.hive.id,
                    device_id=context.device.id,
                    operational_profile_id=context.profile.id,
                    admissibility=admissibility,
                    decision=decision,
                    force_projection=skip_temporal,
                )
            except Exception:
                record_shadow_projection("failure")
                raise

            if projection.projected_at is not None:
                observe_shadow_projection_duration_seconds(
                    (projection.projected_at - decided_at).total_seconds()
                )
                observe_pipeline_processing_duration_seconds(
                    (projection.projected_at - command.received_at).total_seconds()
                )
                observe_end_to_end_latency_seconds(
                    (projection.projected_at - command.observed_at).total_seconds()
                )
            await self._complete_reservation(session, idempotency.processed_event_id if idempotency is not None else None, "completed")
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

    @staticmethod
    def _trust_result_for_duplicate(reason_code: str | None) -> str:
        if reason_code == "CROSS_SOURCE_DUPLICATE":
            return "duplicate_business"
        return "duplicate_source"

    @staticmethod
    def _context_metric_reason(reason_code: str) -> str:
        reason_by_code = {
            "DEVICE_NOT_REGISTERED": "equipment_unknown",
            "DEVICE_NOT_ALLOWED": "equipment_unknown",
            "DEVICE_NOT_COUPLED_TO_HIVE": "hive_unassigned",
            "HIVE_NOT_OPERATIONAL": "hive_inactive",
            "HIVE_CONFLICT": "hive_inactive",
            "OPERATIONAL_PROFILE_NOT_ATTACHED": "profile_unassigned",
            "OPERATIONAL_PROFILE_NOT_AVAILABLE": "profile_unassigned",
        }
        return reason_by_code.get(reason_code, "other")

    @staticmethod
    def _temporal_metric_status(temporal) -> str:
        if temporal.decision is OperationalTemporalDecision.TEMPORALLY_ACCEPTED:
            return "fresh"
        if temporal.reason_code == "OBSERVATION_IN_FUTURE":
            return "future"
        if temporal.reason_code and temporal.reason_code.startswith("OUT_OF_ORDER"):
            return "out_of_order"
        return "stale"

    @staticmethod
    def _record_temporal_quality_metrics(temporal) -> None:
        """Expose each temporal dimension without changing the admission decision."""
        reason_code = temporal.reason_code or ""

        if temporal.decision is OperationalTemporalDecision.TEMPORALLY_ACCEPTED:
            record_event_freshness("fresh")
            record_event_order("in_order")
            record_future_timestamp("within_tolerance")
            return

        if reason_code == "OBSERVATION_TOO_OLD_FOR_PROJECTION":
            record_event_freshness("stale")
            record_event_order("in_order")
            record_future_timestamp("within_tolerance")
            return

        if reason_code == "OBSERVATION_IN_FUTURE":
            record_event_freshness("not_evaluated")
            record_event_order("not_evaluated")
            record_future_timestamp("future")
            return

        if reason_code in {
            "OUT_OF_ORDER_SEQUENCE",
            "OUT_OF_ORDER_OBSERVED_AT",
            "SEQUENCE_ALREADY_PROCESSED",
            "BOOT_CHANGED_WITH_OLD_TIMESTAMP",
        }:
            record_event_freshness("not_evaluated")
            record_event_order("out_of_order")
            record_future_timestamp("within_tolerance")
            return

        record_event_freshness("not_evaluated")
        record_event_order("not_evaluated")
        record_future_timestamp("not_evaluated")
