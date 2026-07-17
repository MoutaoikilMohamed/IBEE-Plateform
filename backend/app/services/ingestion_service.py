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
from app.services.ingestion_trace_recorder import IngestionTraceRecorder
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
        recorder = IngestionTraceRecorder(envelope)

        recorder.record(
            "RECEPTION",
            "IngestionService",
            "RECEIVED",
            details={
                "message": "RawIoTEnvelope transmise par le transport à l'orchestrateur",
                "source": envelope.source,
                "transport": envelope.transport,
                "correlation_id": envelope.correlation_id,
            },
        )

        contract_started = recorder.start_step()

        try:
            validated_envelope = self._source_validator.validate(envelope)

        except AdapterMappingError as exc:
            recorder.record(
                "SOURCE_CONTRACT",
                "SourceContractValidator",
                "FAILED",
                started_at=contract_started,
                details={"error_code": exc.code, "message": str(exc)},
            )
            recorder.skip([
                ("ADAPTATION", "SourceAdapterRegistry"),
                ("IDEMPOTENCE", "IdempotencyService"),
                ("BUSINESS_CONTEXT", "DeviceHiveResolver"),
                ("VALIDATION", "ValidationEngine"),
            ], "Contrat source invalide")

            async with session.begin():
                await coordinator.persist_quarantine(
                    stage="technical",
                    reason_code=exc.code,
                    raw_envelope=envelope.model_dump(mode="json"),
                )
                recorder.record(
                    "PERSISTENCE",
                    "PersistenceCoordinator",
                    "QUARANTINED",
                    details={"object": "IngestionQuarantine", "reason_code": exc.code},
                )
                recorder.skip([
                    ("TWIN_PROJECTION", "TwinProjectionService"),
                    ("REALTIME", "SseCachePublisher"),
                ], "Événement placé en quarantaine technique")
                await recorder.persist(
                    session,
                    final_status="technical_quarantine",
                    final_details={"reason_code": exc.code, "twin_impact": "none"},
                )
            return IngestionOutcome(status="technical_quarantine", reason_code=exc.code)

        recorder.record(
            "SOURCE_CONTRACT",
            "SourceContractValidator",
            "PASS",
            started_at=contract_started,
            details={
                "schema": self._source_validator.get_schema(envelope).__name__,
                "schema_version": envelope.schema_version or "default",
            },
        )

        adapter = self._adapter_registry.get_adapter(validated_envelope)
        
        adapter_started = recorder.start_step()
        try:
            command = adapter.to_measurement_command(validated_envelope)
        except AdapterMappingError as exc:
            recorder.record(
                "ADAPTATION",
                type(adapter).__name__,
                "FAILED",
                started_at=adapter_started,
                details={"error_code": exc.code, "message": str(exc)},
            )
            recorder.skip([
                ("IDEMPOTENCE", "IdempotencyService"),
                ("BUSINESS_CONTEXT", "DeviceHiveResolver"),
                ("VALIDATION", "ValidationEngine"),
            ], "Transformation du payload impossible")
            async with session.begin():
                await coordinator.persist_quarantine(
                    stage="technical",
                    reason_code=exc.code,
                    raw_envelope=envelope.model_dump(mode="json"),
                )
                recorder.record(
                    "PERSISTENCE",
                    "PersistenceCoordinator",
                    "QUARANTINED",
                    details={"object": "IngestionQuarantine", "reason_code": exc.code},
                )
                recorder.skip([
                    ("TWIN_PROJECTION", "TwinProjectionService"),
                    ("REALTIME", "SseCachePublisher"),
                ], "Événement placé en quarantaine technique")
                await recorder.persist(
                    session,
                    final_status="technical_quarantine",
                    final_details={"reason_code": exc.code, "twin_impact": "none"},
                )
            return IngestionOutcome(status="technical_quarantine", reason_code=exc.code)

        recorder.record(
            "ADAPTATION",
            type(adapter).__name__,
            "MAPPED",
            started_at=adapter_started,
            details={
                "output_contract": "MeasurementCommand v1",
                "produced_fields": [
                    field
                    for field, value in command.model_dump(mode="json").items()
                    if value is not None
                ],
            },
        )

        persisted_trace = None
        async with session.begin():
            idempotency_started = recorder.start_step()
            idempotency = await IdempotencyService(
                PostgresProcessedEventRepository(session)
            ).evaluate(command)
            recorder.record(
                "IDEMPOTENCE",
                "IdempotencyService",
                idempotency.status.value.upper(),
                started_at=idempotency_started,
                details={
                    "identity_key": idempotency.identity_key,
                    "payload_hash": idempotency.payload_hash,
                    "reason_code": idempotency.reason_code,
                },
            )
            if idempotency.status == IdempotencyStatus.DUPLICATE:
                recorder.skip([
                    ("BUSINESS_CONTEXT", "DeviceHiveResolver"),
                    ("VALIDATION", "ValidationEngine"),
                    ("PERSISTENCE", "PersistenceCoordinator"),
                    ("TWIN_PROJECTION", "TwinProjectionService"),
                    ("REALTIME", "SseCachePublisher"),
                ], "Doublon arrêté avant traitement métier")
                await recorder.persist(
                    session,
                    final_status="duplicate",
                    command=command,
                    processed_event_id=idempotency.processed_event_id,
                    final_details={"reason_code": "DUPLICATE_EVENT", "twin_impact": "none"},
                )
                return IngestionOutcome(status="duplicate", reason_code="DUPLICATE_EVENT")

            if idempotency.status == IdempotencyStatus.CONFLICT:
                recorder.skip([
                    ("BUSINESS_CONTEXT", "DeviceHiveResolver"),
                    ("VALIDATION", "ValidationEngine"),
                ], "Conflit d'identité détecté")
                await coordinator.persist_quarantine(
                    stage="integrity",
                    reason_code=idempotency.reason_code or "EVENT_ID_PAYLOAD_CONFLICT",
                    command=command,
                    idempotency=idempotency,
                )
                recorder.record(
                    "PERSISTENCE",
                    "PersistenceCoordinator",
                    "QUARANTINED",
                    details={
                        "object": "IngestionQuarantine",
                        "reason_code": idempotency.reason_code,
                    },
                )
                recorder.skip([
                    ("TWIN_PROJECTION", "TwinProjectionService"),
                    ("REALTIME", "SseCachePublisher"),
                ], "Conflit placé en quarantaine d'intégrité")
                await recorder.persist(
                    session,
                    final_status="integrity_quarantine",
                    command=command,
                    processed_event_id=idempotency.processed_event_id,
                    final_details={"reason_code": idempotency.reason_code, "twin_impact": "none"},
                )
                return IngestionOutcome(
                    status="integrity_quarantine",
                    reason_code=idempotency.reason_code,
                )

            resolution_started = recorder.start_step()
            try:
                resolved = await DeviceHiveResolver(session).resolve(command)
            except LookupError as exc:
                recorder.record(
                    "BUSINESS_CONTEXT",
                    "DeviceHiveResolver",
                    "FAILED",
                    started_at=resolution_started,
                    details={"reason_code": str(exc), "device_eui": command.device_eui},
                )
                recorder.skip([
                    ("VALIDATION", "ValidationEngine"),
                ], "Référence métier introuvable")
                await coordinator.persist_quarantine(
                    stage="business_reference",
                    reason_code=str(exc),
                    command=command,
                    idempotency=idempotency,
                )
                recorder.record(
                    "PERSISTENCE",
                    "PersistenceCoordinator",
                    "QUARANTINED",
                    details={"object": "IngestionQuarantine", "reason_code": str(exc)},
                )
                recorder.skip([
                    ("TWIN_PROJECTION", "TwinProjectionService"),
                    ("REALTIME", "SseCachePublisher"),
                ], "Référence métier placée en quarantaine")
                await recorder.persist(
                    session,
                    final_status="reference_quarantine",
                    command=command,
                    processed_event_id=idempotency.processed_event_id,
                    final_details={"reason_code": str(exc), "twin_impact": "none"},
                )
                return IngestionOutcome(status="reference_quarantine", reason_code=str(exc))

            history = await MeasurementHistoryRepository(session).latest_reliable_for_device(
                resolved.device.id
            )
            recorder.record(
                "BUSINESS_CONTEXT",
                "DeviceHiveResolver",
                "RESOLVED",
                started_at=resolution_started,
                details={
                    "device_id": resolved.device.id,
                    "device_eui": resolved.device.dev_eui,
                    "hive_id": resolved.hive.id,
                    "hive_name": resolved.hive.name,
                    "history_available": history.observed_at is not None,
                },
            )

            validation_started = recorder.start_step()
            result = self._validation_engine.evaluate(
                command,
                ValidationContext(
                    hive_id=resolved.hive.id,
                    device_id=resolved.device.id,
                    evaluated_at=_utcnow(),
                    history=history,
                ),
            )
            failed_rules = [rule for rule in result.rule_results if not rule.passed]
            validation_status = {
                "accepted": "PASS",
                "suspicious": "WARNING",
                "rejected": "FAILED",
            }[result.decision.value]
            recorder.record(
                "VALIDATION",
                "ValidationEngine",
                validation_status,
                started_at=validation_started,
                details={
                    "decision": result.decision.value,
                    "ruleset_version": result.ruleset_version,
                    "ruleset_checksum": result.ruleset_checksum,
                    "rules_executed": len(result.rule_results),
                    "rules_passed": len(result.rule_results) - len(failed_rules),
                    "warnings": len([rule for rule in failed_rules if rule.severity.value == "warning"]),
                    "errors": len([rule for rule in failed_rules if rule.severity.value == "error"]),
                    "conformity_index": result.score,
                    "rule_results": [rule.model_dump(mode="json") for rule in result.rule_results],
                },
            )

            persistence_started = recorder.start_step()
            persistence = await coordinator.persist_validation(
                command,
                result,
                device=resolved.device,
                hive_id=resolved.hive.id,
                apiculteur_id=resolved.hive.apiculteur_id,
                idempotency=idempotency,
                ingestion_transport=envelope.transport,
            )
            persisted_objects = {
                "accepted": ["Measurement", "ValidationTrace", "ProcessedEvent", "HiveTwin"],
                "suspicious": ["ObservationCandidate", "ValidationTrace", "ProcessedEvent"],
                "rejected": ["IngestionQuarantine", "ValidationTrace", "ProcessedEvent"],
            }[persistence.status]
            recorder.record(
                "PERSISTENCE",
                "PersistenceCoordinator",
                "COMMITTED",
                started_at=persistence_started,
                details={
                    "transaction": "atomic",
                    "objects": persisted_objects,
                    "measurement_id": persistence.measurement_id,
                    "validation_trace_id": persistence.validation_trace_id,
                },
            )
            if idempotency.processed_event_id is not None:
                await PostgresProcessedEventRepository(session).mark_completed(
                    idempotency.processed_event_id,
                    result.decision.value,
                )

            if persistence.status == "accepted":
                recorder.record(
                    "TWIN_PROJECTION",
                    "TwinProjectionService",
                    "UPDATED",
                    details={
                        "condition": "Mesure acceptée et métriques plus récentes",
                        "measurement_id": persistence.measurement_id,
                        "updated_fields": [
                            field
                            for field in (
                                "temperature_c", "humidity_pct", "sound_level",
                                "door_open", "weight_kg", "battery_v",
                            )
                            if getattr(command, field) is not None
                        ],
                    },
                )
            else:
                recorder.record(
                    "TWIN_PROJECTION",
                    "TwinProjectionService",
                    "SKIPPED",
                    details={"reason": f"Décision {result.decision.value}"},
                )
                recorder.record(
                    "REALTIME",
                    "SseCachePublisher",
                    "SKIPPED",
                    details={"reason": "Aucune projection Twin à publier"},
                )

            persisted_trace = await recorder.persist(
                session,
                final_status=persistence.status,
                command=command,
                processed_event_id=idempotency.processed_event_id,
                validation_trace_id=persistence.validation_trace_id,
                device_id=resolved.device.id,
                hive_id=resolved.hive.id,
                measurement_id=persistence.measurement_id,
                validation_decision=result.decision.value,
                final_details={
                    "twin_impact": "updated" if persistence.status == "accepted" else "none",
                    "persistence_status": persistence.status,
                },
            )

        if persistence.status == "accepted" and persistence.measurement_id is not None:
            realtime_started = recorder.start_step()
            sse_payload = await AcceptedMeasurementProjector(session).enrich_for_live_stream(
                persistence.measurement_id,
                command,
            )
            if persistence.hive_id is not None:
                update_sse_cache(persistence.hive_id, sse_payload)
            if persisted_trace is not None:
                async with session.begin():
                    await recorder.append_persisted_step(
                        session,
                        persisted_trace,
                        stage="REALTIME",
                        component="SseCachePublisher",
                        status="AVAILABLE",
                        started_at=realtime_started,
                        details={
                            "hive_id": persistence.hive_id,
                            "cache_updated": True,
                            "delivery_acknowledged": False,
                        },
                    )
        return IngestionOutcome(
            status=persistence.status,
            measurement_id=persistence.measurement_id,
            hive_id=persistence.hive_id,
        )
