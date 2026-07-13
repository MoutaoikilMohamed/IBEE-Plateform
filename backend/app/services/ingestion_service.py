from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes_hives import update_sse_cache
from app.domain.idempotency import IdempotencyStatus
from app.domain.validation import ValidationContext
from app.infrastructure.iot.adapter_registry import SourceAdapterRegistry
from app.infrastructure.iot.adapters import ChirpStackAdapter, MqttAdapter, SimulatorAdapter
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.history_repository import MeasurementHistoryRepository
from app.infrastructure.iot.processed_event_repository import PostgresProcessedEventRepository
from app.infrastructure.iot.source_contract_validator import SourceContractValidator
from app.services.device_hive_resolver import DeviceHiveResolver
from app.services.accepted_measurement_projector import AcceptedMeasurementProjector
from app.services.idempotency_service import IdempotencyService
from app.services.persistence_coordinator import PersistenceCoordinator
from app.services.validation_engine import ValidationEngine


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class IngestionOutcome:
    status: str
    measurement_id: int | None = None
    hive_id: int | None = None
    reason_code: str | None = None


class IngestionService:
    """Application orchestrator for the full IoT ingestion pipeline."""

    def __init__(
        self,
        source_validator: SourceContractValidator | None = None,
        adapter_registry: SourceAdapterRegistry | None = None,
        validation_engine: ValidationEngine | None = None,
    ) -> None:
        self._source_validator = source_validator or SourceContractValidator()
        self._adapter_registry = adapter_registry or SourceAdapterRegistry(
            [ChirpStackAdapter(), MqttAdapter(), SimulatorAdapter()]
        )
        self._validation_engine = validation_engine or ValidationEngine()

    async def ingest(
        self,
        envelope: RawIoTEnvelope,
        session: AsyncSession,
    ) -> IngestionOutcome:
        coordinator = PersistenceCoordinator(session)
        try:
            validated_envelope = self._source_validator.validate(envelope)
            command = self._adapter_registry.to_measurement_command(validated_envelope)
        except AdapterMappingError as exc:
            async with session.begin():
                await coordinator.persist_quarantine(
                    stage="technical",
                    reason_code=exc.code,
                    raw_envelope=envelope.model_dump(mode="json"),
                )
            return IngestionOutcome(status="technical_quarantine", reason_code=exc.code)

        async with session.begin():
            idempotency = await IdempotencyService(
                PostgresProcessedEventRepository(session)
            ).evaluate(command)
            if idempotency.status == IdempotencyStatus.DUPLICATE:
                return IngestionOutcome(status="duplicate", reason_code="DUPLICATE_EVENT")

            if idempotency.status == IdempotencyStatus.CONFLICT:
                await coordinator.persist_quarantine(
                    stage="integrity",
                    reason_code=idempotency.reason_code or "EVENT_ID_PAYLOAD_CONFLICT",
                    command=command,
                    idempotency=idempotency,
                )
                return IngestionOutcome(
                    status="integrity_quarantine",
                    reason_code=idempotency.reason_code,
                )

            try:
                resolved = await DeviceHiveResolver(session).resolve(command)
            except LookupError as exc:
                await coordinator.persist_quarantine(
                    stage="business_reference",
                    reason_code=str(exc),
                    command=command,
                    idempotency=idempotency,
                )
                return IngestionOutcome(status="reference_quarantine", reason_code=str(exc))

            history = await MeasurementHistoryRepository(session).latest_reliable_for_device(
                resolved.device.id
            )
            result = self._validation_engine.evaluate(
                command,
                ValidationContext(
                    hive_id=resolved.hive.id,
                    device_id=resolved.device.id,
                    evaluated_at=_utcnow(),
                    history=history,
                ),
            )
            persistence = await coordinator.persist_validation(
                command,
                result,
                device=resolved.device,
                hive_id=resolved.hive.id,
                apiculteur_id=resolved.hive.apiculteur_id,
                idempotency=idempotency,
            )
            if idempotency.processed_event_id is not None:
                await PostgresProcessedEventRepository(session).mark_completed(
                    idempotency.processed_event_id,
                    result.decision.value,
                )

        if persistence.status == "accepted" and persistence.measurement_id is not None:
            sse_payload = await AcceptedMeasurementProjector(session).enrich_for_live_stream(
                persistence.measurement_id,
                command,
            )
            if persistence.hive_id is not None:
                update_sse_cache(persistence.hive_id, sse_payload)
        return IngestionOutcome(
            status=persistence.status,
            measurement_id=persistence.measurement_id,
            hive_id=persistence.hive_id,
        )
