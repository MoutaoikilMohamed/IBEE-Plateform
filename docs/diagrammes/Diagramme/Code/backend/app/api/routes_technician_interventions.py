"""Technician workspace API: assigned interventions, field updates and messages."""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.technician_access import require_intervention_access, require_technician_access
from app.db.engine import get_session
from app.models.models import (
    Hive,
    OperationalTwin,
    OperationalTwinSignal,
    TechnicianIntervention,
    TechnicianInterventionMessage,
    TechnicianInterventionUpdate,
    User,
)
from app.services.technician_intervention_service import TechnicianInterventionService


router = APIRouter(dependencies=[Depends(require_intervention_access)])
service = TechnicianInterventionService()


class ReasonRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=4000)


class DiagnosisRequest(BaseModel):
    diagnosis: str = Field(min_length=1, max_length=6000)
    action_taken: str = Field(min_length=1, max_length=6000)


class ProgressRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class ReportRequest(BaseModel):
    report: str = Field(min_length=1, max_length=8000)


class InterventionMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


def _date(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


async def _intervention_or_404(
    reference: str,
    current: dict,
    session: AsyncSession,
    *,
    allow_supervisor: bool = False,
) -> TechnicianIntervention:
    intervention = (await session.execute(
        select(TechnicianIntervention).where(TechnicianIntervention.reference == reference)
    )).scalars().first()
    if intervention is None:
        raise HTTPException(status_code=404, detail="Intervention introuvable")
    if current["role"] == "technician" and intervention.technician_id != current["user_id"]:
        raise HTTPException(status_code=403, detail="Cette intervention n'est pas affectée à votre compte")
    if current["role"] == "supervisor" and (
        not allow_supervisor or intervention.supervisor_id != current["user_id"]
    ):
        raise HTTPException(status_code=403, detail="Cette intervention n'est pas rattachée à votre supervision")
    return intervention


async def _actor_name(session: AsyncSession, current: dict) -> str:
    user = await session.get(User, current["user_id"])
    return (user.full_name or user.email) if user else current["email"]


async def _history_payload(session: AsyncSession, intervention_id: int) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(TechnicianInterventionUpdate)
        .where(TechnicianInterventionUpdate.intervention_id == intervention_id)
        .order_by(TechnicianInterventionUpdate.created_at.asc())
    )).scalars().all()
    return [{
        "id": row.id,
        "type": row.event_type,
        "author": row.author_name,
        "previous_status": row.previous_status,
        "next_status": row.next_status,
        "message": row.message,
        "created_at": _date(row.created_at),
    } for row in rows]


async def _messages_payload(session: AsyncSession, intervention_id: int) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(TechnicianInterventionMessage)
        .where(TechnicianInterventionMessage.intervention_id == intervention_id)
        .order_by(TechnicianInterventionMessage.created_at.asc())
    )).scalars().all()
    return [{
        "id": row.id,
        "author": row.sender_name,
        "role": row.sender_role,
        "content": row.content,
        "created_at": _date(row.created_at),
    } for row in rows]


async def _payload(session: AsyncSession, intervention: TechnicianIntervention, *, detailed: bool = False) -> dict[str, Any]:
    hive = await session.get(Hive, intervention.hive_id)
    supervisor = await session.get(User, intervention.supervisor_id) if intervention.supervisor_id else None
    result: dict[str, Any] = {
        "id": intervention.reference,
        "reference": intervention.reference,
        "hive_id": intervention.hive_id,
        "hive": hive.name if hive else f"Ruche {intervention.hive_id}",
        "apiary": hive.location_name if hive and hive.location_name else "Site non renseigné",
        "priority": intervention.priority,
        "status": intervention.status,
        "title": intervention.title,
        "summary": intervention.summary,
        "incident": intervention.incident_code,
        "instruction": intervention.instruction or "Aucune consigne complémentaire.",
        "supervisor": (supervisor.full_name or supervisor.email) if supervisor else "Superviseur I-BEE",
        "requestedAt": _date(intervention.created_at),
        "dueAt": _date(intervention.due_at),
        "acceptedAt": _date(intervention.accepted_at),
        "startedAt": _date(intervention.started_at),
        "reportedAt": _date(intervention.reported_at),
        "updatedAt": _date(intervention.updated_at),
        "diagnosis": intervention.diagnosis or "",
        "actionTaken": intervention.action_taken or "",
        "blockageReason": intervention.blockage_reason or "",
        "report": intervention.report or "",
    }
    if not detailed:
        return result

    twin = (await session.execute(select(OperationalTwin).where(OperationalTwin.hive_id == intervention.hive_id))).scalars().first()
    signals: list[dict[str, str]] = []
    if twin:
        twin_signals = (await session.execute(
            select(OperationalTwinSignal).where(OperationalTwinSignal.twin_id == twin.id).order_by(OperationalTwinSignal.signal_type)
        )).scalars().all()
        signals = [{
            "label": signal.signal_type.replace("_", " ").title(),
            "value": signal.current_state,
            "tone": "ok" if signal.local_severity == "NORMAL" else "bad" if signal.local_severity == "CRITICAL" else "warn",
            "acquisition_status": signal.acquisition_status,
        } for signal in twin_signals]
        result["operational"] = {
            "severity": twin.global_severity,
            "last_observed_at": _date(twin.last_observed_at),
            "revision": twin.revision,
        }
    else:
        result["operational"] = None
    result["signals"] = signals
    result["history"] = await _history_payload(session, intervention.id)
    result["messages"] = await _messages_payload(session, intervention.id)
    return result


async def _commit_change(
    session: AsyncSession,
    intervention: TechnicianIntervention,
    current: dict,
    change,
) -> dict[str, Any]:
    session.add(intervention)
    session.add(TechnicianInterventionUpdate(
        intervention_id=intervention.id,
        author_id=current["user_id"],
        author_name=await _actor_name(session, current),
        event_type=change.event_type,
        previous_status=change.previous_status,
        next_status=change.next_status,
        message=change.message,
    ))
    await session.commit()
    await session.refresh(intervention)
    return await _payload(session, intervention, detailed=True)


@router.get("/dashboard")
async def technician_dashboard(
    current: dict = Depends(require_technician_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    statement = select(TechnicianIntervention)
    if current["role"] == "technician":
        statement = statement.where(TechnicianIntervention.technician_id == current["user_id"])
    rows = (await session.execute(statement.order_by(TechnicianIntervention.updated_at.desc()))).scalars().all()
    counts = Counter(row.status for row in rows)
    recent_messages = (await session.execute(
        select(TechnicianInterventionMessage)
        .join(TechnicianIntervention, TechnicianIntervention.id == TechnicianInterventionMessage.intervention_id)
        .where(TechnicianIntervention.technician_id == current["user_id"])
        .order_by(TechnicianInterventionMessage.created_at.desc())
        .limit(5)
    )).scalars().all() if current["role"] == "technician" else []
    return {
        "counts": dict(counts),
        "recent": [await _payload(session, row) for row in rows[:5]],
        "messages": [{"reference": message.intervention_id, "author": message.sender_name, "content": message.content, "created_at": _date(message.created_at)} for message in recent_messages],
    }


@router.get("")
async def list_interventions(
    status: str | None = Query(default=None),
    query: str | None = Query(default=None, max_length=100),
    current: dict = Depends(require_technician_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    statement = select(TechnicianIntervention).order_by(TechnicianIntervention.updated_at.desc())
    if current["role"] == "technician":
        statement = statement.where(TechnicianIntervention.technician_id == current["user_id"])
    if status:
        statement = statement.where(TechnicianIntervention.status == status)
    rows = (await session.execute(statement)).scalars().all()
    payloads = [await _payload(session, row) for row in rows]
    if query:
        needle = query.lower().strip()
        payloads = [row for row in payloads if needle in " ".join(str(value).lower() for value in (row["id"], row["hive"], row["title"], row["incident"]))]
    return {"items": payloads, "total": len(payloads)}


@router.get("/{reference}")
async def intervention_detail(
    reference: str,
    current: dict = Depends(require_technician_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _payload(session, intervention, detailed=True)


@router.post("/{reference}/accept")
async def accept_intervention(reference: str, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.accept(intervention))


@router.post("/{reference}/refuse")
async def refuse_intervention(reference: str, request: ReasonRequest, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.refuse(intervention, request.reason))


@router.post("/{reference}/start")
async def start_intervention(reference: str, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.start(intervention))


@router.post("/{reference}/diagnosis")
async def record_diagnosis(reference: str, request: DiagnosisRequest, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.record_diagnosis(intervention, request.diagnosis, request.action_taken))


@router.post("/{reference}/progress")
async def add_progress(reference: str, request: ProgressRequest, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.add_progress(intervention, request.message))


@router.post("/{reference}/block")
async def block_intervention(reference: str, request: ReasonRequest, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.block(intervention, request.reason))


@router.post("/{reference}/resume")
async def resume_intervention(reference: str, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.resume(intervention))


@router.post("/{reference}/report")
async def submit_report(reference: str, request: ReportRequest, current: dict = Depends(require_technician_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session)
    return await _commit_change(session, intervention, current, service.submit_report(intervention, request.report))


@router.get("/{reference}/messages")
async def intervention_messages(reference: str, current: dict = Depends(require_intervention_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session, allow_supervisor=True)
    return {"items": await _messages_payload(session, intervention.id)}


@router.post("/{reference}/messages", status_code=201)
async def send_intervention_message(reference: str, request: InterventionMessageRequest, current: dict = Depends(require_intervention_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    intervention = await _intervention_or_404(reference, current, session, allow_supervisor=True)
    author = await _actor_name(session, current)
    message = TechnicianInterventionMessage(
        intervention_id=intervention.id,
        sender_id=current["user_id"],
        sender_name=author,
        sender_role=current["role"],
        content=request.content.strip(),
    )
    session.add(message)
    session.add(TechnicianInterventionUpdate(
        intervention_id=intervention.id,
        author_id=current["user_id"],
        author_name=author,
        event_type="MESSAGE_SENT",
        previous_status=intervention.status,
        next_status=intervention.status,
        message="Message envoyé au superviseur.",
    ))
    await session.commit()
    await session.refresh(message)
    return {"id": message.id, "author": message.sender_name, "role": message.sender_role, "content": message.content, "created_at": _date(message.created_at)}
