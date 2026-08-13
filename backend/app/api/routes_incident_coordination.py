"""Supervisor API for qualifying and closing operational incidents."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.supervisor_access import require_supervisor_access
from app.db.engine import get_session
from app.models.models import (
    Hive,
    OperationalAnomaly,
    OperationalIncident,
    OperationalIncidentHistory,
    OperationalTwin,
    OperationalTwinEvent,
    OperationalTwinSignal,
)
from app.services.incident_coordination_service import IncidentCoordinationService, utcnow


supervisor_router = APIRouter(dependencies=[Depends(require_supervisor_access)])
service = IncidentCoordinationService()


class NoteRequest(BaseModel):
    note: str = Field(min_length=1, max_length=4000)


class TwinSignalAnomalyRequest(BaseModel):
    signal_type: str = Field(min_length=2, max_length=120)


class IncidentCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    instructions: str | None = Field(default=None, max_length=4000)


class IncidentConfigureRequest(BaseModel):
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    instructions: str | None = Field(default=None, max_length=4000)


class CloseRequest(BaseModel):
    expected_version: int = Field(ge=1)


def _date(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _reference(prefix: str, identifier: int | None = None) -> str:
    suffix = identifier if identifier is not None else int(utcnow().timestamp() * 1000)
    return f"{prefix}-{utcnow():%Y}-{suffix}"


async def _history(session: AsyncSession, incident_id: int) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(OperationalIncidentHistory)
        .where(OperationalIncidentHistory.incident_id == incident_id)
        .order_by(OperationalIncidentHistory.created_at.asc())
    )).scalars().all()
    return [
        {
            "id": row.id,
            "type": row.event_type,
            "details": row.details,
            "created_at": _date(row.created_at),
        }
        for row in rows
    ]


async def _write_history(
    session: AsyncSession,
    incident: OperationalIncident,
    author_id: int | None,
    event_type: str,
    details: dict[str, Any],
) -> None:
    session.add(OperationalIncidentHistory(
        incident_id=incident.id,
        author_id=author_id,
        event_type=event_type,
        details=details,
    ))


async def _hive_or_404(session: AsyncSession, hive_id: int) -> Hive:
    hive = await session.get(Hive, hive_id)
    if hive is None or hive.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Ruche introuvable")
    return hive


async def _anomaly_payload(session: AsyncSession, anomaly: OperationalAnomaly) -> dict[str, Any]:
    hive = await _hive_or_404(session, anomaly.hive_id)
    incident = (await session.execute(
        select(OperationalIncident.reference).where(
            OperationalIncident.primary_anomaly_id == anomaly.id
        )
    )).scalar_one_or_none()
    return {
        "code": anomaly.code,
        "hive_id": anomaly.hive_id,
        "hive_name": hive.name,
        "signal_type": anomaly.signal_type,
        "observed_value": anomaly.observed_value,
        "observed_at": _date(anomaly.observed_at),
        "severity": anomaly.severity,
        "reason_code": anomaly.reason_code,
        "policy_version": anomaly.policy_version,
        "status": anomaly.status,
        "qualification_note": anomaly.qualification_note,
        "false_positive_reason": anomaly.false_positive_reason,
        "source_event_id": anomaly.source_event_id,
        "incident_reference": incident,
    }


async def _incident_payload(
    session: AsyncSession,
    incident: OperationalIncident,
    *,
    detailed: bool = False,
) -> dict[str, Any]:
    hive = await _hive_or_404(session, incident.hive_id)
    result: dict[str, Any] = {
        "reference": incident.reference,
        "hive_id": incident.hive_id,
        "hive_name": hive.name,
        "title": incident.title,
        "priority": incident.priority,
        "instructions": incident.instructions,
        "status": incident.status,
        "cause_treated": incident.cause_treated,
        "operational_return": incident.operational_return,
        "version": incident.version,
        "created_at": _date(incident.created_at),
        "closed_at": _date(incident.closed_at),
    }
    if not detailed:
        return result

    anomalies = (await session.execute(
        select(OperationalAnomaly)
        .where(OperationalAnomaly.hive_id == incident.hive_id)
        .order_by(OperationalAnomaly.created_at.desc())
    )).scalars().all()
    twin = (await session.execute(
        select(OperationalTwin).where(OperationalTwin.hive_id == incident.hive_id)
    )).scalars().first()
    signals = (await session.execute(
        select(OperationalTwinSignal).where(OperationalTwinSignal.twin_id == twin.id)
    )).scalars().all() if twin else []
    result.update({
        "anomalies": [await _anomaly_payload(session, row) for row in anomalies],
        "signals": [
            {
                "signal_type": row.signal_type,
                "state": row.current_state,
                "severity": row.local_severity,
                "observed_at": _date(row.last_observed_at),
            }
            for row in signals
        ],
        "history": await _history(session, incident.id),
    })
    return result


@supervisor_router.get("/anomalies")
async def list_anomalies(
    severity: str | None = None,
    status: str | None = None,
    hive_id: int | None = None,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    statement = select(OperationalAnomaly).order_by(OperationalAnomaly.created_at.desc())
    if severity:
        statement = statement.where(OperationalAnomaly.severity == severity)
    if status:
        statement = statement.where(OperationalAnomaly.status == status)
    if hive_id:
        statement = statement.where(OperationalAnomaly.hive_id == hive_id)
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [await _anomaly_payload(session, row) for row in rows]}


@supervisor_router.post("/anomalies/from-event/{event_id}", status_code=201)
async def create_anomaly_from_event(
    event_id: int,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    event = await session.get(OperationalTwinEvent, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Événement Twin introuvable")
    twin = await session.get(OperationalTwin, event.twin_id)
    if twin is None:
        raise HTTPException(status_code=409, detail="Le Twin associé est introuvable")
    existing = (await session.execute(
        select(OperationalAnomaly).where(OperationalAnomaly.twin_event_id == event.id)
    )).scalars().first()
    if existing:
        return await _anomaly_payload(session, existing)
    anomaly = OperationalAnomaly(
        code=_reference("ANOM", event.id),
        hive_id=twin.hive_id,
        twin_event_id=event.id,
        source_event_id=event.source_event_id,
        signal_type=event.signal_type,
        observed_value=event.new_value,
        observed_at=event.observed_at,
        severity=event.severity,
        reason_code=(event.reason_codes or [event.event_type])[0],
        policy_version=event.policy_version,
    )
    session.add(anomaly)
    await session.commit()
    await session.refresh(anomaly)
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/from-twin/{hive_id}", status_code=201)
async def create_anomaly_from_twin_signal(
    hive_id: int,
    request: TwinSignalAnomalyRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    twin = (await session.execute(
        select(OperationalTwin).where(OperationalTwin.hive_id == hive_id)
    )).scalars().first()
    if twin is None:
        raise HTTPException(status_code=404, detail="Operational Twin introuvable")
    signal = (await session.execute(
        select(OperationalTwinSignal).where(
            OperationalTwinSignal.twin_id == twin.id,
            OperationalTwinSignal.signal_type == request.signal_type,
        )
    )).scalars().first()
    if signal is None:
        raise HTTPException(status_code=404, detail="Signal projeté introuvable")
    if signal.acquisition_status == "OK" and signal.local_severity == "NORMAL":
        raise HTTPException(
            status_code=409,
            detail="Ce signal est normal. Aucun incident ne doit être créé sans anomalie projetée.",
        )

    latest_event = (await session.execute(
        select(OperationalTwinEvent)
        .where(
            OperationalTwinEvent.twin_id == twin.id,
            OperationalTwinEvent.signal_type == signal.signal_type,
        )
        .order_by(OperationalTwinEvent.projected_at.desc())
    )).scalars().first()
    if latest_event:
        existing = (await session.execute(
            select(OperationalAnomaly).where(OperationalAnomaly.twin_event_id == latest_event.id)
        )).scalars().first()
        if existing:
            return await _anomaly_payload(session, existing)

    existing_open = (await session.execute(
        select(OperationalAnomaly)
        .where(
            OperationalAnomaly.hive_id == hive_id,
            OperationalAnomaly.signal_type == signal.signal_type,
            OperationalAnomaly.status.in_(["DETECTED", "QUALIFIED", "INCIDENT_CREATED"]),
        )
        .order_by(OperationalAnomaly.created_at.desc())
    )).scalars().first()
    if existing_open:
        return await _anomaly_payload(session, existing_open)

    severity = signal.local_severity if signal.local_severity != "NORMAL" else "DEGRADED"
    reason_code = signal.local_state if signal.acquisition_status == "OK" else f"ACQUISITION_{signal.acquisition_status}"
    anomaly = OperationalAnomaly(
        code=_reference("ANOM"),
        hive_id=hive_id,
        twin_event_id=latest_event.id if latest_event else None,
        source_event_id=signal.last_source_event_id or twin.last_source_event_id,
        signal_type=signal.signal_type,
        observed_value=signal.current_state,
        observed_at=signal.last_observed_at,
        severity=severity,
        reason_code=reason_code,
        policy_version=twin.policy_version,
    )
    session.add(anomaly)
    await session.commit()
    await session.refresh(anomaly)
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/{code}/qualify")
async def qualify_anomaly(
    code: str,
    request: NoteRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    anomaly = (await session.execute(
        select(OperationalAnomaly).where(OperationalAnomaly.code == code)
    )).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    service.qualify_anomaly(anomaly, request.note)
    anomaly.qualified_by_id = current["user_id"]
    session.add(anomaly)
    await session.commit()
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/{code}/false-positive")
async def false_positive(
    code: str,
    request: NoteRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    anomaly = (await session.execute(
        select(OperationalAnomaly).where(OperationalAnomaly.code == code)
    )).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    service.mark_false_positive(anomaly, request.note)
    anomaly.qualified_by_id = current["user_id"]
    session.add(anomaly)
    await session.commit()
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/{code}/incidents", status_code=201)
async def create_incident(
    code: str,
    request: IncidentCreateRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    anomaly = (await session.execute(
        select(OperationalAnomaly).where(OperationalAnomaly.code == code)
    )).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    if anomaly.status != "QUALIFIED":
        raise HTTPException(
            status_code=409,
            detail="Une anomalie doit être qualifiée avant la création d'un incident",
        )
    incident = OperationalIncident(
        reference=_reference("INC"),
        hive_id=anomaly.hive_id,
        primary_anomaly_id=anomaly.id,
        supervisor_id=current["user_id"],
        title=request.title.strip(),
        priority=request.priority,
        instructions=request.instructions.strip() if request.instructions else None,
    )
    anomaly.status = "INCIDENT_CREATED"
    session.add(incident)
    await session.flush()
    await _write_history(session, incident, current["user_id"], "INCIDENT_CREATED", {"anomaly": anomaly.code})
    await session.commit()
    await session.refresh(incident)
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.get("/incidents")
async def list_incidents(session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    rows = (await session.execute(
        select(OperationalIncident).order_by(OperationalIncident.updated_at.desc())
    )).scalars().all()
    return {"items": [await _incident_payload(session, row) for row in rows]}


@supervisor_router.get("/incidents/{reference}")
async def incident_detail(reference: str, session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(
        select(OperationalIncident).where(OperationalIncident.reference == reference)
    )).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.post("/incidents/{reference}/configure")
async def configure_incident(
    reference: str,
    request: IncidentConfigureRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    incident = (await session.execute(
        select(OperationalIncident).where(OperationalIncident.reference == reference)
    )).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    change = service.configure_incident(incident, request.priority, request.instructions)
    await _write_history(session, incident, current["user_id"], change.event_type, change.details)
    session.add(incident)
    await session.commit()
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.post("/incidents/{reference}/close")
async def close_incident(
    reference: str,
    request: CloseRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    incident = (await session.execute(
        select(OperationalIncident).where(OperationalIncident.reference == reference)
    )).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    change = service.close_incident(incident, request.expected_version)
    await _write_history(session, incident, current["user_id"], change.event_type, change.details)
    session.add(incident)
    await session.commit()
    return await _incident_payload(session, incident, detailed=True)
