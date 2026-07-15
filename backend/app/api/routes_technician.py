from __future__ import annotations

"""Read-only technical observability API for the technician cockpit."""

from datetime import datetime, timedelta, timezone
from time import perf_counter
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user
from app.core.settings import settings
from app.db.engine import get_session
from app.models.models import (
    Device,
    Hive,
    HiveTwin,
    HiveTwinMetric,
    IngestionTrace,
    IngestionTraceStep,
    IngestionQuarantine,
    Measurement,
    ObservationCandidate,
    ProcessedEvent,
    TestCampaign,
    TestCaseResult,
    TwinEvent,
    ValidationTrace,
)
from app.core.thresholds import get_thresholds
from app.domain.measurement_command import MeasurementCommand
from app.domain.twin_simulation import TwinSimulationRequest
from app.infrastructure.iot.adapter_registry import SourceAdapterRegistry
from app.infrastructure.iot.adapters import ChirpStackAdapter, MqttAdapter, SimulatorAdapter
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.source_contract_validator import SourceContractValidator
from app.services.candidate_review_service import (
    CandidateAlreadyReviewedError,
    CandidateNotFoundError,
    CandidateReferenceError,
    CandidateReviewService,
)
from app.services.pipeline_sandbox_service import PipelineSandboxService
from app.services.ruleset_service import get_active_ruleset
from app.services.twin_scenario_simulation_service import (
    TwinScenarioSimulationService,
    TwinSimulationDeviceNotFoundError,
    TwinSimulationHiveNotFoundError,
)
from app.services.twin_state_policy import TwinStatePolicy
from app.validation.rule_catalog import RULE_DEFINITIONS, render_condition

router = APIRouter()


TWIN_METRIC_FIELDS = (
    "temperature_c",
    "humidity_pct",
    "weight_kg",
    "sound_level",
    "door_open",
    "battery_v",
    "gps_lat",
    "gps_lng",
    "rssi",
    "snr",
)


class CandidateReviewRequest(BaseModel):
    action: Literal["confirm", "quarantine"]
    reason_code: Literal[
        "intervention_verified",
        "sensor_verified",
        "context_consistent",
        "sensor_fault",
        "data_inconsistent",
        "context_unverified",
        "other",
    ]
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_reason(self) -> "CandidateReviewRequest":
        allowed = {
            "confirm": {"intervention_verified", "sensor_verified", "context_consistent", "other"},
            "quarantine": {"sensor_fault", "data_inconsistent", "context_unverified", "other"},
        }
        if self.reason_code not in allowed[self.action]:
            raise ValueError("Le motif ne correspond pas à la décision")
        if self.reason_code == "other" and not (self.note or "").strip():
            raise ValueError("Une note est obligatoire pour le motif 'Autre'")
        return self


class MappingDryRunRequest(BaseModel):
    payload: dict[str, Any]


class PipelineSandboxRequest(BaseModel):
    payload: dict[str, Any]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _require_technician_access(current: dict = Depends(get_current_user)) -> dict:
    """Technicians administer technical data; ordinary users must not see it."""
    if current.get("is_pending") or current.get("role") not in {"technician", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Accès technicien requis")
    return current


def _campaign_payload(campaign: TestCampaign) -> dict[str, Any]:
    return {
        "id": campaign.id,
        "public_id": campaign.public_id,
        "status": campaign.status,
        "trigger_source": campaign.trigger_source,
        "branch": campaign.branch,
        "commit_sha": campaign.commit_sha,
        "environment_label": campaign.environment_label,
        "started_at": campaign.started_at,
        "finished_at": campaign.finished_at,
        "duration_seconds": campaign.duration_seconds,
        "tests_total": campaign.tests_total,
        "tests_passed": campaign.tests_passed,
        "tests_failed": campaign.tests_failed,
        "tests_errors": campaign.tests_errors,
        "tests_skipped": campaign.tests_skipped,
        "junit_filename": campaign.junit_filename,
        "environment": campaign.environment_payload,
    }


def _test_case_payload(result: TestCaseResult) -> dict[str, Any]:
    return {
        "id": result.id,
        "node_id": result.node_id,
        "suite_name": result.suite_name,
        "name": result.name,
        "classname": result.classname,
        "file_path": result.file_path,
        "category": result.category,
        "pillar": result.pillar,
        "status": result.status,
        "duration_seconds": result.duration_seconds,
        "failure_message": result.failure_message,
        "captured_output": result.captured_output,
        "properties": result.properties_payload,
    }


def _trace_payload(trace: ValidationTrace, device: Device | None, hive: Hive | None) -> dict[str, Any]:
    return {
        "id": trace.id,
        "processed_event_id": trace.processed_event_id,
        "device_eui": device.dev_eui if device else None,
        "hive_id": hive.id if hive else trace.hive_id,
        "hive_name": hive.name if hive else None,
        "source": trace.source,
        "ingestion_transport": trace.ingestion_transport,
        "processing_latency_ms": trace.processing_latency_ms,
        "decision": trace.decision,
        "ruleset_version": trace.ruleset_version,
        "ruleset_checksum": trace.ruleset_checksum,
        "score": trace.score,
        "idempotency_status": trace.idempotency_status,
        "idempotency_warning": trace.idempotency_warning,
        "command_payload": trace.command_payload,
        "result_payload": trace.result_payload,
        "created_at": trace.created_at,
    }


async def _ingestion_trace_payload(
    trace: IngestionTrace,
    session: AsyncSession,
) -> dict[str, Any]:
    steps = (await session.execute(
        select(IngestionTraceStep)
        .where(IngestionTraceStep.ingestion_trace_id == trace.id)
        .order_by(IngestionTraceStep.sequence)
    )).scalars().all()
    device = await session.get(Device, trace.device_id) if trace.device_id else None
    hive = await session.get(Hive, trace.hive_id) if trace.hive_id else None
    validation_trace = (
        await session.get(ValidationTrace, trace.validation_trace_id)
        if trace.validation_trace_id
        else None
    )
    processed_event = (
        await session.get(ProcessedEvent, trace.processed_event_id)
        if trace.processed_event_id
        else None
    )
    twin_events: list[TwinEvent] = []
    if trace.source_event_id:
        twin_events = list((await session.execute(
            select(TwinEvent)
            .where(TwinEvent.source_event_id == trace.source_event_id)
            .order_by(TwinEvent.occurred_at)
        )).scalars().all())

    return {
        "id": trace.id,
        "public_id": trace.public_id,
        "correlation_id": trace.correlation_id,
        "source": trace.source,
        "ingestion_transport": trace.ingestion_transport,
        "source_event_id": trace.source_event_id,
        "processed_event_id": trace.processed_event_id,
        "validation_trace_id": trace.validation_trace_id,
        "device_id": trace.device_id,
        "device_eui": device.dev_eui if device else None,
        "hive_id": trace.hive_id,
        "hive_name": hive.name if hive else None,
        "measurement_id": trace.measurement_id,
        "final_status": trace.final_status,
        "validation_decision": trace.validation_decision,
        "started_at": trace.started_at,
        "completed_at": trace.completed_at,
        "total_duration_ms": trace.total_duration_ms,
        "raw_envelope": trace.raw_envelope,
        "command_payload": trace.command_payload,
        "final_details": trace.final_details,
        "steps": [{
            "id": step.id,
            "sequence": step.sequence,
            "stage": step.stage,
            "component": step.component,
            "status": step.status,
            "started_at": step.started_at,
            "completed_at": step.completed_at,
            "duration_ms": step.duration_ms,
            "details": step.details,
        } for step in steps],
        "validation": (
            _trace_payload(validation_trace, device, hive)
            if validation_trace
            else None
        ),
        "idempotency": ({
            "status": processed_event.status,
            "validation_decision": processed_event.validation_decision,
            "duplicate_count": processed_event.duplicate_count,
            "first_received_at": processed_event.first_received_at,
            "last_received_at": processed_event.last_received_at,
        } if processed_event else None),
        "twin_events": [{
            "id": event.id,
            "event_type": event.event_type,
            "field_name": event.field_name,
            "previous_value": event.previous_value,
            "new_value": event.new_value,
            "measurement_id": event.measurement_id,
            "policy_version": event.policy_version,
            "occurred_at": event.occurred_at,
        } for event in twin_events],
    }


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _validation_rule_category(code: str) -> str:
    if code in {"MEASUREMENT_VALUES_PRESENT", "MEASUREMENT_FRESHNESS", "MEASUREMENT_NOT_IN_FUTURE"}:
        return "quality"
    if code.endswith("_RANGE"):
        return "physical"
    if code == "HISTORY_AVAILABLE" or code == "MEASUREMENT_ORDER" or code.endswith("_DELTA"):
        return "temporal"
    return "business"


def _build_validation_summary(
    traces: list[ValidationTrace],
    *,
    period_hours: int,
) -> dict[str, Any]:
    decisions = {"accepted": 0, "suspicious": 0, "rejected": 0}
    latencies: list[float] = []
    rules: dict[str, dict[str, Any]] = {}

    for trace in traces:
        decision = trace.decision.lower()
        if decision in decisions:
            decisions[decision] += 1
        if trace.processing_latency_ms is not None:
            latencies.append(trace.processing_latency_ms)

        for result in trace.result_payload.get("rule_results", []):
            code = str(result.get("code", "UNKNOWN_RULE"))
            aggregate = rules.setdefault(code, {
                "code": code,
                "category": _validation_rule_category(code),
                "severity": str(result.get("severity", "info")),
                "evaluated": 0,
                "violations": 0,
                "suspicious_decisions": 0,
                "rejected_decisions": 0,
            })
            aggregate["evaluated"] += 1
            if result.get("passed") is False:
                aggregate["violations"] += 1
                if decision == "suspicious":
                    aggregate["suspicious_decisions"] += 1
                elif decision == "rejected":
                    aggregate["rejected_decisions"] += 1

    evaluated = sum(decisions.values())
    acceptance_rate = round(decisions["accepted"] / evaluated * 100, 1) if evaluated else None
    rule_violations = sorted(
        (rule for rule in rules.values() if rule["violations"] > 0),
        key=lambda rule: (-rule["violations"], rule["code"]),
    )
    return {
        "period_hours": period_hours,
        "evaluated": evaluated,
        **decisions,
        "acceptance_rate": acceptance_rate,
        "twin_protected": decisions["suspicious"] + decisions["rejected"],
        "average_processing_latency_ms": (
            round(sum(latencies) / len(latencies), 1) if latencies else None
        ),
        "rule_violations": rule_violations,
    }


def _mapping_strategy(source: str, payload: dict[str, Any]) -> str:
    if source == "chirpstack":
        if isinstance(payload.get("object"), dict):
            return "object décodé"
        if payload.get("data"):
            return "data Base64"
        return "indéterminée"
    return "objet measurements" if isinstance(payload.get("measurements"), dict) else "champs racine"


@router.post("/mappings/{source}/dry-run")
async def mapping_dry_run(
    source: Literal["chirpstack", "mqtt", "simulator"],
    request: MappingDryRunRequest,
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Execute source contract and adapter mapping without any persistence."""
    started_at = perf_counter()
    envelope = RawIoTEnvelope(
        source=source,
        transport="unknown",
        payload=request.payload,
    )
    registry = SourceAdapterRegistry([
        ChirpStackAdapter(),
        MqttAdapter(),
        SimulatorAdapter(),
    ])
    steps: list[dict[str, str]] = []
    try:
        validated = SourceContractValidator().validate(envelope)
        steps.append({
            "name": "Contrat source",
            "status": "PASS",
            "detail": "Structure et champs minimaux conformes",
        })
        command = registry.to_measurement_command(validated)
        steps.append({
            "name": f"{type(registry.get_adapter(validated)).__name__}",
            "status": "PASS",
            "detail": "Payload transformé en MeasurementCommand",
        })
    except AdapterMappingError as exc:
        failed_stage = "Contrat source" if exc.code in {
            "UNSUPPORTED_CONTRACT",
            "INVALID_PAYLOAD_STRUCTURE",
        } else "Adapter mapping"
        steps.append({
            "name": failed_stage,
            "status": "FAILED",
            "detail": str(exc),
        })
        return {
            "status": "failed",
            "source": source,
            "strategy": _mapping_strategy(source, request.payload),
            "steps": steps,
            "command": None,
            "produced_fields": [],
            "warnings": [],
            "error": {"code": exc.code, "message": str(exc)},
            "duration_ms": round((perf_counter() - started_at) * 1000, 2),
            "persisted": False,
        }

    command_payload = command.model_dump(mode="json")
    produced_fields = [
        field
        for field, value in command_payload.items()
        if value is not None
    ]
    warnings = []
    if command.source_event_id is None:
        warnings.append({
            "code": "STRONG_IDENTITY_UNAVAILABLE",
            "message": "Aucun identifiant d'événement source n'a été produit.",
        })
    return {
        "status": "mapped",
        "source": source,
        "strategy": _mapping_strategy(source, request.payload),
        "steps": steps,
        "command": command_payload,
        "produced_fields": produced_fields,
        "warnings": warnings,
        "error": None,
        "duration_ms": round((perf_counter() - started_at) * 1000, 2),
        "persisted": False,
    }


@router.post("/sandbox/{source}/execute")
async def execute_pipeline_sandbox(
    source: Literal["chirpstack", "mqtt", "simulator"],
    request: PipelineSandboxRequest,
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Run contract, mapping, idempotency, validation and Twin preview read-only."""
    return await PipelineSandboxService(session).execute(source, request.payload)


@router.post("/twins/{hive_id}/simulate")
async def simulate_hive_twin(
    hive_id: int,
    request: TwinSimulationRequest,
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Evaluate a temporal Twin scenario without writing or publishing."""
    try:
        return await TwinScenarioSimulationService(session).simulate(
            hive_id,
            request,
        )
    except TwinSimulationHiveNotFoundError:
        raise HTTPException(status_code=404, detail="Ruche introuvable")
    except TwinSimulationDeviceNotFoundError:
        raise HTTPException(
            status_code=409,
            detail="Aucun équipement n'est associé à cette ruche",
        )


@router.get("/quality/campaigns")
async def list_test_campaigns(
    limit: int = Query(default=20, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> list[dict[str, Any]]:
    campaigns = (await session.execute(
        select(TestCampaign)
        .order_by(TestCampaign.started_at.desc())
        .limit(limit)
    )).scalars().all()
    return [_campaign_payload(campaign) for campaign in campaigns]


@router.get("/quality/campaigns/latest")
async def get_latest_test_campaign(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    campaign = (await session.execute(
        select(TestCampaign)
        .order_by(TestCampaign.started_at.desc())
        .limit(1)
    )).scalars().first()
    if campaign is None:
        raise HTTPException(status_code=404, detail="Aucune campagne de tests importée")
    results = (await session.execute(
        select(TestCaseResult)
        .where(TestCaseResult.campaign_id == campaign.id)
        .order_by(TestCaseResult.category, TestCaseResult.name)
    )).scalars().all()
    return {
        **_campaign_payload(campaign),
        "cases": [_test_case_payload(result) for result in results],
    }


@router.get("/quality/campaigns/{public_id}")
async def get_test_campaign(
    public_id: str,
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    campaign = (await session.execute(
        select(TestCampaign).where(TestCampaign.public_id == public_id)
    )).scalars().first()
    if campaign is None:
        raise HTTPException(status_code=404, detail="Campagne introuvable")
    results = (await session.execute(
        select(TestCaseResult)
        .where(TestCaseResult.campaign_id == campaign.id)
        .order_by(TestCaseResult.category, TestCaseResult.name)
    )).scalars().all()
    return {
        **_campaign_payload(campaign),
        "cases": [_test_case_payload(result) for result in results],
    }


@router.get("/sources/chirpstack")
async def chirpstack_source_health(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Return auditable operational health for the ChirpStack ingestion source."""
    now = _utcnow()
    window_start = now - timedelta(hours=24)
    trace_rows = (await session.execute(
        select(ValidationTrace)
        .where(
            ValidationTrace.source == "chirpstack",
            ValidationTrace.created_at >= window_start,
        )
        .order_by(ValidationTrace.created_at.desc())
    )).scalars().all()

    decision_counts = {"accepted": 0, "suspicious": 0, "rejected": 0}
    latencies: list[float] = []
    for trace in trace_rows:
        decision = trace.decision.lower()
        if decision in decision_counts:
            decision_counts[decision] += 1
        if trace.processing_latency_ms is not None:
            latencies.append(trace.processing_latency_ms)

    bucket_start = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=22)
    buckets = [{
        "label": (bucket_start + timedelta(hours=index * 2)).strftime("%Hh"),
        "count": 0,
    } for index in range(12)]
    for trace in trace_rows:
        trace_time = _as_utc(trace.created_at)
        delta_hours = (trace_time - bucket_start).total_seconds() / 3600
        index = int(delta_hours // 2)
        if 0 <= index < len(buckets):
            buckets[index]["count"] += 1

    recent_rows = (await session.execute(
        select(ValidationTrace, Device, Hive)
        .outerjoin(Device, Device.id == ValidationTrace.device_id)
        .outerjoin(Hive, Hive.id == ValidationTrace.hive_id)
        .where(ValidationTrace.source == "chirpstack")
        .order_by(ValidationTrace.created_at.desc())
        .limit(12)
    )).all()
    latest = trace_rows[0] if trace_rows else None
    latest_decision = latest.decision.lower() if latest else None
    last_received_at = latest.created_at if latest else None
    is_connected = bool(
        last_received_at
        and _as_utc(last_received_at) >= now - timedelta(minutes=5)
    )

    return {
        "source": {
            "id": "chirpstack",
            "name": "ChirpStack EU868",
            "type": "ChirpStack v4",
            "region": "EU868",
            "adapter": "ChirpStackAdapter",
            "contract": "chirpstack-uplink-v4",
            "authentication": "Configurée - secret masqué",
            "primary_transport": "Kafka",
            "primary_transport_enabled": settings.kafka_enabled,
            "fallback_transport": "Webhook HTTP",
            "fallback_path": "/webhooks/chirpstack/uplink",
        },
        "status": {
            "is_connected": is_connected,
            "last_received_at": last_received_at,
            "last_transport": latest.ingestion_transport if latest else None,
            "last_decision": latest_decision,
        },
        "health_24h": {
            "traces_total": len(trace_rows),
            "accepted": decision_counts["accepted"],
            "suspicious": decision_counts["suspicious"],
            "rejected": decision_counts["rejected"],
            "average_processing_latency_ms": round(sum(latencies) / len(latencies), 1) if latencies else None,
            "hourly_traces": buckets,
        },
        "recent_activity": [_trace_payload(trace, device, hive) for trace, device, hive in recent_rows],
    }


@router.get("/pipeline/summary")
async def pipeline_summary(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, int]:
    """Return aggregate figures for the operational pipeline dashboard."""
    decision_rows = (await session.execute(
        select(ValidationTrace.decision, func.count(ValidationTrace.id)).group_by(ValidationTrace.decision)
    )).all()
    decisions = {decision.lower(): count for decision, count in decision_rows}

    duplicate_count = (await session.execute(
        select(func.coalesce(func.sum(ProcessedEvent.duplicate_count), 0))
    )).scalar_one()
    quarantine_count = (await session.execute(select(func.count(IngestionQuarantine.id)))).scalar_one()
    twin_rows = (await session.execute(
        select(HiveTwin.connectivity_status, func.count(HiveTwin.id)).group_by(HiveTwin.connectivity_status)
    )).all()
    twins = {status.lower(): count for status, count in twin_rows}

    return {
        "traces_total": sum(decisions.values()),
        "accepted": decisions.get("accepted", 0),
        "suspicious": decisions.get("suspicious", 0),
        "rejected": decisions.get("rejected", 0),
        "duplicates": int(duplicate_count or 0),
        "technical_quarantines": quarantine_count,
        "twins_total": sum(twins.values()),
        "twins_online": twins.get("online", 0),
    }


@router.get("/validation/summary")
async def validation_summary(
    hours: int = Query(default=24, ge=1, le=168),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Aggregate actual ValidationTrace evidence for the requested period."""
    window_start = _utcnow() - timedelta(hours=hours)
    traces = (await session.execute(
        select(ValidationTrace).where(ValidationTrace.created_at >= window_start)
    )).scalars().all()
    return _build_validation_summary(list(traces), period_hours=hours)


@router.get("/validation/rules")
async def validation_rule_catalog(
    hours: int = Query(default=24, ge=1, le=168),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Expose code-owned rule metadata with observed execution statistics."""
    ruleset = get_active_ruleset()
    window_start = _utcnow() - timedelta(hours=hours)
    traces = (await session.execute(
        select(ValidationTrace).where(ValidationTrace.created_at >= window_start)
    )).scalars().all()
    statistics = {
        code: {
            "executions": 0,
            "violations": 0,
            "suspicious_decisions": 0,
            "rejected_decisions": 0,
            "last_violation_at": None,
        }
        for code in RULE_DEFINITIONS
    }
    for trace in traces:
        for result in trace.result_payload.get("rule_results", []):
            code = result.get("code")
            if code not in statistics:
                continue
            stats = statistics[code]
            stats["executions"] += 1
            if result.get("passed") is False:
                stats["violations"] += 1
                previous_violation = stats["last_violation_at"]
                if (
                    previous_violation is None
                    or _as_utc(trace.created_at) > _as_utc(previous_violation)
                ):
                    stats["last_violation_at"] = trace.created_at
                if trace.decision == "suspicious":
                    stats["suspicious_decisions"] += 1
                elif trace.decision == "rejected":
                    stats["rejected_decisions"] += 1

    return {
        "ruleset": {
            "version": ruleset.version,
            "checksum": ruleset.checksum(),
            "active_rules": len([rule for rule in ruleset.rules if rule.enabled]),
            "disabled_rules": len([rule for rule in ruleset.rules if not rule.enabled]),
            "period_hours": hours,
            "decision_policy": {
                "error": "REJECTED",
                "warning": "SUSPICIOUS",
                "otherwise": "ACCEPTED",
            },
        },
        "rules": [{
            **RULE_DEFINITIONS[configuration.code].model_dump(mode="json"),
            "enabled": configuration.enabled,
            "parameters": configuration.parameters,
            "condition": render_condition(
                RULE_DEFINITIONS[configuration.code],
                configuration,
            ),
            "statistics": statistics[configuration.code],
        } for configuration in ruleset.rules],
    }


@router.get("/traces")
async def list_validation_traces(
    limit: int = Query(default=50, ge=1, le=200),
    hours: int | None = Query(default=None, ge=1, le=168),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> list[dict[str, Any]]:
    statement = (
        select(ValidationTrace, Device, Hive)
        .outerjoin(Device, Device.id == ValidationTrace.device_id)
        .outerjoin(Hive, Hive.id == ValidationTrace.hive_id)
    )
    if hours is not None:
        statement = statement.where(
            ValidationTrace.created_at >= _utcnow() - timedelta(hours=hours)
        )
    rows = (await session.execute(
        statement.order_by(ValidationTrace.created_at.desc()).limit(limit)
    )).all()
    return [_trace_payload(trace, device, hive) for trace, device, hive in rows]


@router.get("/traces/{trace_id}")
async def get_validation_trace(
    trace_id: int,
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    row = (await session.execute(
        select(ValidationTrace, Device, Hive)
        .outerjoin(Device, Device.id == ValidationTrace.device_id)
        .outerjoin(Hive, Hive.id == ValidationTrace.hive_id)
        .where(ValidationTrace.id == trace_id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Trace de validation introuvable")
    return _trace_payload(*row)


@router.get("/ingestion-traces/latest")
async def get_latest_ingestion_trace(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any] | None:
    trace = (await session.execute(
        select(IngestionTrace).order_by(IngestionTrace.started_at.desc()).limit(1)
    )).scalars().first()
    return await _ingestion_trace_payload(trace, session) if trace else None


@router.get("/ingestion-traces/{public_id}")
async def get_ingestion_trace(
    public_id: str,
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    trace = (await session.execute(
        select(IngestionTrace).where(IngestionTrace.public_id == public_id)
    )).scalars().first()
    if trace is None:
        raise HTTPException(status_code=404, detail="Trace d'ingestion introuvable")
    return await _ingestion_trace_payload(trace, session)


@router.get("/candidates")
async def list_observation_candidates(
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(ObservationCandidate, Device, Hive)
        .join(Device, Device.id == ObservationCandidate.device_id)
        .join(Hive, Hive.id == ObservationCandidate.hive_id)
        .where(ObservationCandidate.review_status == "pending")
        .order_by(ObservationCandidate.created_at.desc())
        .limit(limit)
    )).all()
    return [{
        "id": candidate.id,
        "processed_event_id": candidate.processed_event_id,
        "device_eui": device.dev_eui,
        "hive_id": hive.id,
        "hive_name": hive.name,
        "observed_at": candidate.observed_at,
        "command_payload": candidate.command_payload,
        "validation_payload": candidate.validation_payload,
        "review_status": candidate.review_status,
        "reviewed_by_id": candidate.reviewed_by_id,
        "review_note": candidate.review_note,
        "reviewed_at": candidate.reviewed_at,
        "created_at": candidate.created_at,
    } for candidate, device, hive in rows]


@router.post("/candidates/{candidate_id}/review")
async def review_observation_candidate(
    candidate_id: int,
    payload: CandidateReviewRequest,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    """Apply one explicit and auditable human decision to a candidate."""
    async with session.begin():
        try:
            outcome = await CandidateReviewService(session).review(
                candidate_id=candidate_id,
                action=payload.action,
                reason_code=payload.reason_code,
                reviewer_id=current["user_id"],
                note=payload.note,
            )
        except CandidateNotFoundError:
            raise HTTPException(status_code=404, detail="Candidate introuvable")
        except CandidateAlreadyReviewedError:
            raise HTTPException(status_code=409, detail="Cette candidate a déjà été traitée")
        except CandidateReferenceError:
            raise HTTPException(status_code=409, detail="Référence ruche ou équipement introuvable")
        return outcome.as_dict()


def _twin_payload(
    twin: HiveTwin,
    hive: Hive,
    metrics: list[HiveTwinMetric],
    events: list[TwinEvent] | None = None,
    pending_candidates: int = 0,
    device_euis: list[str] | None = None,
) -> dict[str, Any]:
    metric_by_name = {metric.metric_name: metric for metric in metrics}
    gps_lat = metric_by_name.get("gps_lat")
    gps_lng = metric_by_name.get("gps_lng")
    age_seconds = (
        max(0.0, (_utcnow() - _as_utc(twin.last_reliable_measurement_at)).total_seconds())
        if twin.last_reliable_measurement_at else None
    )
    payload: dict[str, Any] = {
        "id": twin.id,
        "hive_id": hive.id,
        "hive_name": hive.name,
        "location_name": hive.location_name,
        "lifecycle_status": twin.lifecycle_status,
        "connectivity_status": twin.connectivity_status,
        "health_status": twin.health_status,
        "reliability_status": twin.reliability_status,
        "revision": twin.revision,
        "model_version": twin.model_version,
        "policy_version": twin.policy_version,
        "recency_policy_version": twin.recency_policy_version,
        "last_reliable_measurement_at": twin.last_reliable_measurement_at,
        "data_age_seconds": age_seconds,
        "last_connectivity_check_at": twin.last_connectivity_check_at,
        "updated_at": twin.updated_at,
        "pending_candidates": pending_candidates,
        "device_euis": device_euis or [],
        "stale_metrics": sum(metric.freshness_status != "fresh" for metric in metrics),
        "gps": (
            {"lat": gps_lat.current_value, "lng": gps_lng.current_value}
            if gps_lat is not None and gps_lng is not None else None
        ),
        "metrics": [{
            "name": metric.metric_name,
            "value": metric.current_value,
            "unit": metric.unit,
            "observed_at": metric.observed_at,
            "freshness_status": metric.freshness_status,
            "measurement_id": metric.measurement_id,
        } for metric in metrics],
    }
    if events is not None:
        payload["events"] = [{
            "id": event.id,
            "event_type": event.event_type,
            "field_name": event.field_name,
            "previous_value": event.previous_value,
            "new_value": event.new_value,
            "occurred_at": event.occurred_at,
        } for event in events]
    return payload


@router.get("/twins")
async def list_twins(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(HiveTwin, Hive).join(Hive, Hive.id == HiveTwin.hive_id).order_by(Hive.name)
    )).all()
    twin_ids = [twin.id for twin, _ in rows if twin.id is not None]
    metric_rows = (await session.execute(
        select(HiveTwinMetric).where(HiveTwinMetric.twin_id.in_(twin_ids))
    )).scalars().all() if twin_ids else []
    metrics_by_twin: dict[int, list[HiveTwinMetric]] = {}
    for metric in metric_rows:
        metrics_by_twin.setdefault(metric.twin_id, []).append(metric)
    candidate_rows = (await session.execute(
        select(ObservationCandidate.hive_id, func.count(ObservationCandidate.id))
        .where(ObservationCandidate.review_status == "pending")
        .group_by(ObservationCandidate.hive_id)
    )).all()
    candidates_by_hive = {hive_id: count for hive_id, count in candidate_rows}
    device_rows = (await session.execute(
        select(Device.hive_id, Device.dev_eui).where(Device.hive_id.in_([hive.id for _, hive in rows]))
    )).all() if rows else []
    devices_by_hive: dict[int, list[str]] = {}
    for hive_id, dev_eui in device_rows:
        devices_by_hive.setdefault(hive_id, []).append(dev_eui)
    return [
        _twin_payload(
            twin,
            hive,
            metrics_by_twin.get(twin.id, []),
            pending_candidates=candidates_by_hive.get(hive.id, 0),
            device_euis=devices_by_hive.get(hive.id, []),
        )
        for twin, hive in rows
    ]


@router.get("/twins/summary")
async def twin_fleet_summary(
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    twins = (await session.execute(select(HiveTwin))).scalars().all()
    pending_candidates = (await session.execute(
        select(func.count(ObservationCandidate.id)).where(
            ObservationCandidate.review_status == "pending"
        )
    )).scalar_one()

    def counts(field_name: str) -> dict[str, int]:
        result: dict[str, int] = {}
        for twin in twins:
            value = str(getattr(twin, field_name, "unknown") or "unknown").lower()
            result[value] = result.get(value, 0) + 1
        return result

    return {
        "total": len(twins),
        "health": counts("health_status"),
        "connectivity": counts("connectivity_status"),
        "reliability": counts("reliability_status"),
        "pending_candidates": pending_candidates,
        "policy": {
            "recency_version": "twin-recency-v1",
            "delayed_after_seconds": settings.twin_delayed_after_seconds,
            "offline_after_seconds": settings.twin_offline_after_seconds,
        },
    }


def _failed_rule_codes(validation_payload: dict[str, Any]) -> list[str]:
    rows = validation_payload.get("rule_results") or validation_payload.get("evaluations") or []
    codes: list[str] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        status = str(row.get("status") or row.get("outcome") or "").lower()
        passed = row.get("passed")
        if passed is True or status in {"pass", "passed", "accepted", "conform"}:
            continue
        code = row.get("rule_code") or row.get("code") or row.get("rule_id") or row.get("name")
        if code:
            codes.append(str(code))
    return codes


async def _twin_metric_context(
    session: AsyncSession,
    hive_id: int,
    metrics: list[HiveTwinMetric],
) -> list[dict[str, Any]]:
    """Build the evidence shown around each reliable Twin metric."""
    measurement_ids = [metric.measurement_id for metric in metrics]
    accepted_ingestion_rows = (await session.execute(
        select(IngestionTrace).where(IngestionTrace.measurement_id.in_(measurement_ids))
    )).scalars().all() if measurement_ids else []
    accepted_trace_by_measurement = {
        row.measurement_id: row for row in accepted_ingestion_rows if row.measurement_id is not None
    }

    validation_rows = (await session.execute(
        select(ValidationTrace)
        .where(ValidationTrace.hive_id == hive_id)
        .order_by(ValidationTrace.created_at.desc())
        .limit(200)
    )).scalars().all()
    validation_ids = [row.id for row in validation_rows if row.id is not None]
    ingestion_rows = (await session.execute(
        select(IngestionTrace).where(IngestionTrace.validation_trace_id.in_(validation_ids))
    )).scalars().all() if validation_ids else []
    ingestion_by_validation = {
        row.validation_trace_id: row for row in ingestion_rows if row.validation_trace_id is not None
    }

    pending_rows = (await session.execute(
        select(ObservationCandidate)
        .where(
            ObservationCandidate.hive_id == hive_id,
            ObservationCandidate.review_status == "pending",
        )
        .order_by(ObservationCandidate.observed_at.desc())
    )).scalars().all()

    measurements = (await session.execute(
        select(Measurement)
        .join(Device, Device.id == Measurement.device_id)
        .where(Device.hive_id == hive_id)
        .order_by(Measurement.ts.desc())
        .limit(300)
    )).scalars().all()

    latest_by_metric: dict[str, ValidationTrace] = {}
    for trace in validation_rows:
        for metric_name in TWIN_METRIC_FIELDS:
            if metric_name not in latest_by_metric and trace.command_payload.get(metric_name) is not None:
                latest_by_metric[metric_name] = trace

    candidate_by_metric: dict[str, ObservationCandidate] = {}
    for candidate in pending_rows:
        for metric_name in TWIN_METRIC_FIELDS:
            if metric_name not in candidate_by_metric and candidate.command_payload.get(metric_name) is not None:
                candidate_by_metric[metric_name] = candidate

    history_by_metric: dict[str, list[dict[str, Any]]] = {}
    for measurement in measurements:
        for metric_name in TWIN_METRIC_FIELDS:
            value = getattr(measurement, metric_name, None)
            if value is None or len(history_by_metric.setdefault(metric_name, [])) >= 24:
                continue
            history_by_metric[metric_name].append({"value": value, "observed_at": measurement.ts})

    reliable_by_metric = {metric.metric_name: metric for metric in metrics}
    visible_names = set(reliable_by_metric) | set(latest_by_metric) | set(candidate_by_metric)
    contexts: list[dict[str, Any]] = []
    for metric_name in TWIN_METRIC_FIELDS:
        if metric_name not in visible_names:
            continue
        metric = reliable_by_metric.get(metric_name)
        accepted_trace = accepted_trace_by_measurement.get(metric.measurement_id) if metric else None
        latest_trace = latest_by_metric.get(metric_name)
        latest_ingestion = ingestion_by_validation.get(latest_trace.id) if latest_trace else None
        candidate = candidate_by_metric.get(metric_name)
        contexts.append({
            "name": metric_name,
            "unit": metric.unit if metric else None,
            "reliable": ({
                "value": metric.current_value,
                "observed_at": metric.observed_at,
                "freshness_status": metric.freshness_status,
                "measurement_id": metric.measurement_id,
                "decision": "accepted",
                "trace_public_id": accepted_trace.public_id if accepted_trace else None,
            } if metric else None),
            "latest_received": ({
                "value": latest_trace.command_payload.get(metric_name),
                "observed_at": latest_trace.command_payload.get("observed_at") or latest_trace.created_at,
                "decision": latest_trace.decision,
                "source": latest_trace.source,
                "ruleset_version": latest_trace.ruleset_version,
                "trace_public_id": latest_ingestion.public_id if latest_ingestion else None,
            } if latest_trace else None),
            "candidate": ({
                "id": candidate.id,
                "value": candidate.command_payload.get(metric_name),
                "observed_at": candidate.observed_at,
                "reason_codes": _failed_rule_codes(candidate.validation_payload),
            } if candidate else None),
            "history": list(reversed(history_by_metric.get(metric_name, []))),
        })
    return contexts


@router.get("/twins/{hive_id}")
async def get_twin(
    hive_id: int,
    event_limit: int = Query(default=20, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> dict[str, Any]:
    row = (await session.execute(
        select(HiveTwin, Hive).join(Hive, Hive.id == HiveTwin.hive_id).where(HiveTwin.hive_id == hive_id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Digital Twin introuvable")
    twin, hive = row
    metrics = (await session.execute(
        select(HiveTwinMetric).where(HiveTwinMetric.twin_id == twin.id)
    )).scalars().all()
    events = (await session.execute(
        select(TwinEvent).where(TwinEvent.twin_id == twin.id).order_by(TwinEvent.occurred_at.desc()).limit(event_limit)
    )).scalars().all()
    pending_candidates = (await session.execute(
        select(func.count(ObservationCandidate.id)).where(
            ObservationCandidate.hive_id == hive.id,
            ObservationCandidate.review_status == "pending",
        )
    )).scalar_one()
    device_euis = (await session.execute(
        select(Device.dev_eui).where(Device.hive_id == hive.id)
    )).scalars().all()
    payload = _twin_payload(
        twin,
        hive,
        metrics,
        events,
        pending_candidates=pending_candidates,
        device_euis=list(device_euis),
    )
    metric_values = {metric.metric_name: metric.current_value for metric in metrics}
    policy_result = TwinStatePolicy().evaluate(
        metric_values,
        await get_thresholds(session, hive.id),
    )
    payload["metric_context"] = await _twin_metric_context(session, hive.id, metrics)
    payload["health_explanation"] = {
        "status": twin.health_status,
        "policy_version": policy_result.policy_version,
        "reason_codes": policy_result.reason_codes,
        "evaluated_metrics": [
            name for name in ("temperature_c", "humidity_pct", "battery_v", "sound_level")
            if name in metric_values
        ],
    }
    return payload
