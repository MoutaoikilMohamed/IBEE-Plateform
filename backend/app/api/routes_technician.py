from __future__ import annotations

"""Read-only technical observability API for the technician cockpit."""

from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user
from app.db.engine import get_session
from app.models.models import (
    Device,
    Hive,
    HiveTwin,
    HiveTwinMetric,
    IngestionQuarantine,
    Measurement,
    ObservationCandidate,
    ProcessedEvent,
    TwinEvent,
    ValidationTrace,
)
from app.domain.measurement_command import MeasurementCommand
from app.services.twin_projection_service import TwinProjectionService

router = APIRouter()


class CandidateReviewRequest(BaseModel):
    action: Literal["confirm", "quarantine"]
    note: str | None = Field(default=None, max_length=500)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _require_technician_access(current: dict = Depends(get_current_user)) -> dict:
    """Technicians administer technical data; ordinary users must not see it."""
    if current.get("is_pending") or current.get("role") not in {"technician", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Accès technicien requis")
    return current


def _trace_payload(trace: ValidationTrace, device: Device | None, hive: Hive | None) -> dict[str, Any]:
    return {
        "id": trace.id,
        "processed_event_id": trace.processed_event_id,
        "device_eui": device.dev_eui if device else None,
        "hive_id": hive.id if hive else trace.hive_id,
        "hive_name": hive.name if hive else None,
        "decision": trace.decision,
        "ruleset_version": trace.ruleset_version,
        "score": trace.score,
        "idempotency_status": trace.idempotency_status,
        "idempotency_warning": trace.idempotency_warning,
        "command_payload": trace.command_payload,
        "result_payload": trace.result_payload,
        "created_at": trace.created_at,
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


@router.get("/traces")
async def list_validation_traces(
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
    _: dict = Depends(_require_technician_access),
) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(ValidationTrace, Device, Hive)
        .outerjoin(Device, Device.id == ValidationTrace.device_id)
        .outerjoin(Hive, Hive.id == ValidationTrace.hive_id)
        .order_by(ValidationTrace.created_at.desc())
        .limit(limit)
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
    """Apply one explicit human decision to a suspicious observation.

    Confirming deliberately bypasses automatic revalidation: it is a documented
    operator override. The original suspicious trace is preserved unchanged.
    """
    async with session.begin():
        candidate = (await session.execute(
            select(ObservationCandidate)
            .where(ObservationCandidate.id == candidate_id)
            .with_for_update()
        )).scalars().first()
        if candidate is None:
            raise HTTPException(status_code=404, detail="Candidate introuvable")
        if candidate.review_status != "pending":
            raise HTTPException(status_code=409, detail="Cette candidate a déjà été traitée")

        candidate.reviewed_by_id = current["user_id"]
        candidate.review_note = payload.note
        candidate.reviewed_at = _utcnow()

        if payload.action == "quarantine":
            candidate.review_status = "quarantined"
            session.add(candidate)
            session.add(IngestionQuarantine(
                processed_event_id=candidate.processed_event_id,
                device_id=candidate.device_id,
                hive_id=candidate.hive_id,
                stage="manual_review",
                reason_code="TECHNICIAN_QUARANTINE",
                command_payload=candidate.command_payload,
                validation_payload=candidate.validation_payload,
            ))
            return {"candidate_id": candidate.id, "status": candidate.review_status}

        command = MeasurementCommand.model_validate(candidate.command_payload)
        device = await session.get(Device, candidate.device_id)
        hive = await session.get(Hive, candidate.hive_id)
        if device is None or hive is None:
            raise HTTPException(status_code=409, detail="Référence ruche ou équipement introuvable")

        measurement = Measurement(
            device_id=device.id,
            apiculteur_id=hive.apiculteur_id,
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
        )
        session.add(measurement)
        await session.flush()
        twin = await TwinProjectionService(session).project_accepted(command, measurement, hive.id)
        candidate.review_status = "confirmed"
        session.add(candidate)
        session.add(TwinEvent(
            twin_id=twin.id,
            event_type="CANDIDATE_CONFIRMED",
            new_value="manual_operator_confirmation",
            measurement_id=measurement.id,
            source_event_id=command.source_event_id,
            policy_version=twin.policy_version,
        ))
        return {
            "candidate_id": candidate.id,
            "status": candidate.review_status,
            "measurement_id": measurement.id,
            "hive_id": hive.id,
            "twin_revision": twin.revision,
        }


def _twin_payload(twin: HiveTwin, hive: Hive, metrics: list[HiveTwinMetric], events: list[TwinEvent] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": twin.id,
        "hive_id": hive.id,
        "hive_name": hive.name,
        "lifecycle_status": twin.lifecycle_status,
        "connectivity_status": twin.connectivity_status,
        "health_status": twin.health_status,
        "revision": twin.revision,
        "model_version": twin.model_version,
        "policy_version": twin.policy_version,
        "last_reliable_measurement_at": twin.last_reliable_measurement_at,
        "last_connectivity_check_at": twin.last_connectivity_check_at,
        "updated_at": twin.updated_at,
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
    return [_twin_payload(twin, hive, metrics_by_twin.get(twin.id, [])) for twin, hive in rows]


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
    return _twin_payload(twin, hive, metrics, events)
