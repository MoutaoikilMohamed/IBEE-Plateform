from __future__ import annotations

from datetime import datetime, timezone
from time import perf_counter
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import HistorySnapshot, ValidationContext
from app.infrastructure.iot.adapter_registry import SourceAdapterRegistry
from app.infrastructure.iot.adapters import (
    ChirpStackAdapter,
    MqttAdapter,
    SimulatorAdapter,
)
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.history_repository import MeasurementHistoryRepository
from app.infrastructure.iot.source_contract_validator import SourceContractValidator
from app.models.models import Device, Hive
from app.services.idempotency_probe import IdempotencyProbe
from app.services.ruleset_service import get_active_ruleset
from app.services.twin_projection_preview import TwinProjectionPreviewService
from app.services.validation_engine import ValidationEngine


SandboxSource = Literal["chirpstack", "mqtt", "simulator"]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PipelineSandboxService:
    """Run the real deterministic pipeline with read-only output adapters."""

    def __init__(
        self,
        session: AsyncSession,
        validation_engine: ValidationEngine | None = None,
    ) -> None:
        self._session = session
        self._validation_engine = validation_engine or ValidationEngine()
        self._contract_validator = SourceContractValidator()
        self._registry = SourceAdapterRegistry([
            ChirpStackAdapter(),
            MqttAdapter(),
            SimulatorAdapter(),
        ])

    async def execute(
        self,
        source: SandboxSource,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        execution_started = perf_counter()
        envelope = RawIoTEnvelope(
            source=source,
            transport="simulator",
            payload=payload,
            metadata={"mode": "sandbox", "persistence": False},
        )
        ruleset = get_active_ruleset()
        steps: list[dict[str, Any]] = []
        versions: dict[str, str | None] = {
            "source_contract": None,
            "canonical_contract": "measurement-command-v1",
            "ruleset": ruleset.version,
            "ruleset_checksum": ruleset.checksum(),
            "twin_policy": "twin-policy-v1",
        }

        self._add_step(
            steps,
            "SOURCE",
            "RawIoTEnvelope",
            "SIMULATED",
            perf_counter(),
            "Enveloppe créée dans le contexte sandbox",
        )

        contract_started = perf_counter()
        try:
            source_schema = self._contract_validator.get_schema(envelope)
            validated_envelope = self._contract_validator.validate(envelope)
            versions["source_contract"] = source_schema.__name__
            self._add_step(
                steps,
                "CONTRACT",
                "SourceContractValidator",
                "PASS",
                contract_started,
                f"Contrat {source_schema.__name__} valide",
            )

            mapping_started = perf_counter()
            adapter = self._registry.get_adapter(validated_envelope)
            command = adapter.to_measurement_command(validated_envelope)
            self._add_step(
                steps,
                "MAPPING",
                type(adapter).__name__,
                "PASS",
                mapping_started,
                "Payload transformé en MeasurementCommand",
            )
        except AdapterMappingError as exc:
            self._add_step(
                steps,
                "CONTRACT_OR_MAPPING",
                "SourceContractValidator / SourceAdapterRegistry",
                "FAIL",
                contract_started,
                str(exc),
                {"error_code": exc.code},
            )
            return self._failed_response(
                envelope,
                steps,
                versions,
                execution_started,
                exc.code,
                str(exc),
            )

        idempotency_started = perf_counter()
        idempotency = await IdempotencyProbe(self._session).evaluate(command)
        identity_status, identity_detail = self._identity_step(idempotency)
        self._add_step(
            steps,
            "IDEMPOTENCY",
            "IdempotencyProbe",
            identity_status,
            idempotency_started,
            identity_detail,
            {
                "identity_key": idempotency.identity_key,
                "reason_code": idempotency.reason_code,
                "reservation_performed": False,
            },
        )

        if idempotency.status in {
            IdempotencyStatus.DUPLICATE,
            IdempotencyStatus.CONFLICT,
        }:
            self._add_skipped_steps(
                steps,
                "Arrêt conforme à la décision d’idempotence",
            )
            return {
                "status": "stopped",
                "outcome": idempotency.status.value,
                "sandbox_trace_id": f"SIM-{envelope.correlation_id[:8]}",
                "source": source,
                "command": command.model_dump(mode="json"),
                "idempotency": idempotency.model_dump(mode="json"),
                "business_context": None,
                "validation": None,
                "twin_preview": {
                    "projection_status": "BLOCKED_IDEMPOTENCY",
                    "would_persist": False,
                    "comparisons": [],
                },
                "steps": steps,
                "versions": versions,
                "persistence": self._persistence_proof(),
                "duration_ms": round((perf_counter() - execution_started) * 1000, 2),
            }

        context_started = perf_counter()
        device, hive, history = await self._read_business_context(command)
        context_status = "RESOLVED" if device and hive else "SIMULATED"
        context_detail = (
            f"Device associé à {hive.name}"
            if device and hive
            else "Device non rattaché : historique vide et seuils globaux"
        )
        self._add_step(
            steps,
            "BUSINESS_CONTEXT",
            "ReadOnlyDeviceHiveResolver",
            context_status,
            context_started,
            context_detail,
            {
                "device_id": device.id if device else None,
                "hive_id": hive.id if hive else None,
                "history_available": history.observed_at is not None,
            },
        )

        validation_started = perf_counter()
        validation = self._validation_engine.evaluate(
            command,
            ValidationContext(
                hive_id=hive.id if hive and hive.id is not None else 0,
                device_id=device.id if device and device.id is not None else 0,
                evaluated_at=_utcnow(),
                history=history,
            ),
        )
        validation_status = {
            "accepted": "PASS",
            "suspicious": "WARNING",
            "rejected": "FAIL",
        }[validation.decision.value]
        failed_rules = [rule for rule in validation.rule_results if not rule.passed]
        self._add_step(
            steps,
            "VALIDATION",
            "ValidationEngine",
            validation_status,
            validation_started,
            (
                f"{len(validation.rule_results)} règles exécutées, "
                f"{len(failed_rules)} violation(s)"
            ),
            {
                "decision": validation.decision.value,
                "score": validation.score,
                "failed_rules": [rule.code for rule in failed_rules],
            },
        )

        preview_started = perf_counter()
        baseline_metrics = {
            name: value
            for name, value in {
                "temperature_c": history.temperature_c,
                "humidity_pct": history.humidity_pct,
                "weight_kg": history.weight_kg,
            }.items()
            if value is not None
        }
        twin_preview = await TwinProjectionPreviewService(self._session).preview(
            command,
            validation,
            hive.id if hive else None,
            baseline_metrics,
        )
        projection_status = (
            "SIMULATED"
            if twin_preview["projection_status"] == "AUTHORIZED"
            else "SKIPPED"
        )
        self._add_step(
            steps,
            "TWIN_PREVIEW",
            "TwinProjectionPreviewService",
            projection_status,
            preview_started,
            twin_preview["projection_status"],
            {
                "health_before": twin_preview.get("health_before"),
                "health_after": twin_preview.get("health_after"),
                "would_persist": False,
            },
        )

        return {
            "status": "completed",
            "outcome": validation.decision.value,
            "sandbox_trace_id": f"SIM-{envelope.correlation_id[:8]}",
            "source": source,
            "command": command.model_dump(mode="json"),
            "idempotency": idempotency.model_dump(mode="json"),
            "business_context": {
                "resolution": context_status.lower(),
                "device_id": device.id if device else None,
                "device_eui": command.device_eui,
                "hive_id": hive.id if hive else None,
                "hive_name": hive.name if hive else None,
                "history": history.model_dump(mode="json"),
            },
            "validation": validation.model_dump(mode="json"),
            "twin_preview": twin_preview,
            "steps": steps,
            "versions": versions,
            "persistence": self._persistence_proof(),
            "duration_ms": round((perf_counter() - execution_started) * 1000, 2),
        }

    async def _read_business_context(
        self,
        command: MeasurementCommand,
    ) -> tuple[Device | None, Hive | None, HistorySnapshot]:
        device = (
            await self._session.execute(
                select(Device).where(Device.dev_eui == command.device_eui.lower())
            )
        ).scalars().first()
        if device is None or device.id is None or device.hive_id is None:
            return device, None, HistorySnapshot()

        hive = await self._session.get(Hive, device.hive_id)
        if hive is None or hive.deleted_at is not None:
            return device, None, HistorySnapshot()

        history = await MeasurementHistoryRepository(
            self._session
        ).latest_reliable_for_device(device.id)
        return device, hive, history

    @staticmethod
    def _identity_step(decision: IdempotencyDecision) -> tuple[str, str]:
        if decision.status == IdempotencyStatus.NEW:
            return "SIMULATED", "Identité nouvelle ; aucune réservation persistante"
        if decision.status == IdempotencyStatus.DUPLICATE:
            return "DUPLICATE", "Événement déjà traité avec un payload identique"
        if decision.status == IdempotencyStatus.CONFLICT:
            return "FAIL", "Identité existante associée à un payload différent"
        return "SIMULATED", "Identité forte absente ; contrôle non applicable"

    @staticmethod
    def _add_step(
        steps: list[dict[str, Any]],
        stage: str,
        component: str,
        status: str,
        started_at: float,
        detail: str,
        evidence: dict[str, Any] | None = None,
    ) -> None:
        steps.append({
            "sequence": len(steps) + 1,
            "stage": stage,
            "component": component,
            "status": status,
            "detail": detail,
            "duration_ms": round((perf_counter() - started_at) * 1000, 2),
            "evidence": evidence or {},
        })

    def _add_skipped_steps(self, steps: list[dict[str, Any]], reason: str) -> None:
        for stage, component in (
            ("BUSINESS_CONTEXT", "ReadOnlyDeviceHiveResolver"),
            ("VALIDATION", "ValidationEngine"),
            ("TWIN_PREVIEW", "TwinProjectionPreviewService"),
        ):
            self._add_step(
                steps,
                stage,
                component,
                "SKIPPED",
                perf_counter(),
                reason,
            )

    @staticmethod
    def _persistence_proof() -> dict[str, Any]:
        return {
            "performed": False,
            "transaction_opened": False,
            "objects_created": [],
            "notifications_published": False,
        }

    def _failed_response(
        self,
        envelope: RawIoTEnvelope,
        steps: list[dict[str, Any]],
        versions: dict[str, str | None],
        execution_started: float,
        code: str,
        message: str,
    ) -> dict[str, Any]:
        return {
            "status": "failed",
            "outcome": "invalid_payload",
            "sandbox_trace_id": f"SIM-{envelope.correlation_id[:8]}",
            "source": envelope.source,
            "command": None,
            "idempotency": None,
            "business_context": None,
            "validation": None,
            "twin_preview": None,
            "steps": steps,
            "versions": versions,
            "persistence": self._persistence_proof(),
            "error": {"code": code, "message": message},
            "duration_ms": round((perf_counter() - execution_started) * 1000, 2),
        }
