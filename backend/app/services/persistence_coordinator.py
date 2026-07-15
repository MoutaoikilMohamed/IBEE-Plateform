from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.idempotency import IdempotencyDecision
from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationDecision, ValidationResult
from app.models.models import (
    Device,
    IngestionQuarantine,
    Measurement,
    ObservationCandidate,
    ValidationTrace,
)
from app.services.twin_projection_service import TwinProjectionService


@dataclass(frozen=True)
class PersistenceOutcome:
    status: str
    hive_id: int | None = None
    measurement_id: int | None = None
    validation_trace_id: int | None = None
    sse_payload: dict[str, Any] | None = None


class PersistenceCoordinator:
    """Writes a validation outcome atomically; it never commits on its own."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def persist_validation(
        self,
        command: MeasurementCommand,
        result: ValidationResult,
        *,
        device: Device,
        hive_id: int,
        apiculteur_id: int | None,
        idempotency: IdempotencyDecision,
        ingestion_transport: str = "unknown",
    ) -> PersistenceOutcome:
        command_payload = command.model_dump(mode="json")
        result_payload = result.model_dump(mode="json")
        processing_latency_ms = max(
            0.0,
            (datetime.now(timezone.utc) - command.received_at).total_seconds() * 1000,
        )
        validation_trace = ValidationTrace(
                processed_event_id=idempotency.processed_event_id,
                device_id=device.id,
                hive_id=hive_id,
                source=command.source,
                ingestion_transport=ingestion_transport,
                processing_latency_ms=processing_latency_ms,
                decision=result.decision.value,
                ruleset_version=result.ruleset_version,
                ruleset_checksum=result.ruleset_checksum,
                score=result.score,
                idempotency_status=idempotency.status.value,
                idempotency_warning=(
                    idempotency.reason_code
                    if idempotency.status.value == "not_applicable"
                    else None
                ),
                command_payload=command_payload,
                result_payload=result_payload,
            )
        self._session.add(validation_trace)
        await self._session.flush()

        if result.decision == ValidationDecision.ACCEPTED:
            measurement = self._build_measurement(command, device, apiculteur_id)
            self._session.add(measurement)
            await self._session.flush()
            await TwinProjectionService(self._session).project_accepted(
                command,
                measurement,
                hive_id,
            )
            return PersistenceOutcome(
                status=result.decision.value,
                hive_id=hive_id,
                measurement_id=measurement.id,
                validation_trace_id=validation_trace.id,
            )

        if result.decision == ValidationDecision.SUSPICIOUS:
            self._session.add(
                ObservationCandidate(
                    processed_event_id=idempotency.processed_event_id,
                    device_id=device.id,
                    hive_id=hive_id,
                    apiculteur_id=apiculteur_id,
                    observed_at=command.observed_at,
                    command_payload=command_payload,
                    validation_payload=result_payload,
                )
            )
            return PersistenceOutcome(
                status=result.decision.value,
                hive_id=hive_id,
                validation_trace_id=validation_trace.id,
            )

        self._session.add(
            IngestionQuarantine(
                processed_event_id=idempotency.processed_event_id,
                device_id=device.id,
                hive_id=hive_id,
                stage="quality",
                reason_code=self._first_failed_rule_code(result),
                command_payload=command_payload,
                validation_payload=result_payload,
            )
        )
        return PersistenceOutcome(
            status=result.decision.value,
            hive_id=hive_id,
            validation_trace_id=validation_trace.id,
        )

    async def persist_quarantine(
        self,
        *,
        stage: str,
        reason_code: str,
        raw_envelope: dict[str, Any] | None = None,
        command: MeasurementCommand | None = None,
        idempotency: IdempotencyDecision | None = None,
        device_id: int | None = None,
        hive_id: int | None = None,
        validation: ValidationResult | None = None,
    ) -> None:
        self._session.add(
            IngestionQuarantine(
                processed_event_id=idempotency.processed_event_id if idempotency else None,
                device_id=device_id,
                hive_id=hive_id,
                stage=stage,
                reason_code=reason_code,
                raw_envelope=raw_envelope,
                command_payload=command.model_dump(mode="json") if command else None,
                validation_payload=validation.model_dump(mode="json") if validation else None,
            )
        )

    @staticmethod
    def _build_measurement(
        command: MeasurementCommand,
        device: Device,
        apiculteur_id: int | None,
    ) -> Measurement:
        return Measurement(
            device_id=device.id,
            apiculteur_id=apiculteur_id,
            ts=command.observed_at,
            temperature_c=command.temperature_c,
            humidity_pct=command.humidity_pct,
            sound_level=command.sound_level,
            door_open=command.door_open,
            weight_kg=command.weight_kg,
            gps_lat=command.gps_lat,
            gps_lng=command.gps_lng,
            battery_v=command.battery_v,
            rssi=round(command.rssi) if command.rssi is not None else None,
            snr=command.snr,
            # Optional AI enrichment is deliberately projected after the
            # validation transaction commits.
        )

    @staticmethod
    def _first_failed_rule_code(result: ValidationResult) -> str:
        return next(
            (rule.code for rule in result.rule_results if not rule.passed),
            "VALIDATION_REJECTED",
        )
