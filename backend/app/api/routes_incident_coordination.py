"""Supervisor coordination and farmer local-verification API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.technician_access import require_supervisor_access
from app.core.dependencies import get_current_user
from app.db.engine import get_session
from app.models.models import (
    Apiculteur,
    Hive,
    LocalVerificationDeclaration,
    LocalVerificationItem,
    LocalVerificationItemResponse,
    LocalVerificationRequest,
    OperationalAnomaly,
    OperationalIncident,
    OperationalIncidentHistory,
    OperationalTwin,
    OperationalTwinEvent,
    OperationalTwinSignal,
    TechnicianIntervention,
    User,
    UserRole,
)
from app.services.incident_coordination_service import (
    ACTIVE_INTERVENTION_STATUSES,
    IncidentCoordinationService,
    utcnow,
)
from app.services.coordination_communication_service import (
    add_system_message,
    create_verification_conversation,
    find_verification_conversation,
    notify,
)


supervisor_router = APIRouter(dependencies=[Depends(require_supervisor_access)])
farmer_router = APIRouter()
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


class InterventionCreateRequest(BaseModel):
    technician_id: int
    title: str = Field(min_length=3, max_length=180)
    summary: str = Field(min_length=3, max_length=4000)
    instruction: str | None = Field(default=None, max_length=4000)
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"


class VerificationItemInput(BaseModel):
    code: str = Field(min_length=2, max_length=80)
    label: str = Field(min_length=2, max_length=160)
    instruction: str | None = Field(default=None, max_length=1000)
    required: bool = True


class VerificationCreateRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=3000)
    instructions: str | None = Field(default=None, max_length=4000)
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    due_at: datetime | None = None
    anomaly_code: str | None = None
    initial_message: str | None = Field(default=None, max_length=4000)
    items: list[VerificationItemInput] = Field(min_length=1, max_length=12)


class VerificationResponseInput(BaseModel):
    item_id: int
    outcome: Literal["CONFORME", "ANOMALIE_CONSTATEE", "NON_VERIFIABLE"]
    comment: str | None = Field(default=None, max_length=2000)


class VerificationDeclareRequest(BaseModel):
    overall_result: Literal["CONFORME", "ANOMALIE_CONSTATEE", "NON_VERIFIABLE"]
    general_note: str | None = Field(default=None, max_length=4000)
    verified_at: datetime
    responses: list[VerificationResponseInput] = Field(min_length=1, max_length=12)


class ResolutionRequest(BaseModel):
    verification_reference: str


class CloseRequest(BaseModel):
    expected_version: int = Field(ge=1)


def _date(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _reference(prefix: str, identifier: int | None = None) -> str:
    suffix = identifier if identifier is not None else int(utcnow().timestamp() * 1000)
    return f"{prefix}-{utcnow():%Y}-{suffix}"


async def _actor_name(session: AsyncSession, user_id: int, fallback: str) -> str:
    user = await session.get(User, user_id)
    return (user.full_name or user.email) if user else fallback


async def _history(session: AsyncSession, incident_id: int) -> list[dict[str, Any]]:
    rows = (await session.execute(
        select(OperationalIncidentHistory)
        .where(OperationalIncidentHistory.incident_id == incident_id)
        .order_by(OperationalIncidentHistory.created_at.asc())
    )).scalars().all()
    return [{"id": row.id, "type": row.event_type, "details": row.details, "created_at": _date(row.created_at)} for row in rows]


async def _write_history(session: AsyncSession, incident: OperationalIncident, author_id: int | None, event_type: str, details: dict[str, Any]) -> None:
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
        select(OperationalIncident.reference).where(OperationalIncident.primary_anomaly_id == anomaly.id)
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


async def _verification_payload(session: AsyncSession, request: LocalVerificationRequest, *, detailed: bool = False) -> dict[str, Any]:
    hive = await _hive_or_404(session, request.hive_id)
    supervisor = await session.get(User, request.requested_by_id)
    result: dict[str, Any] = {
        "reference": request.reference,
        "incident_id": request.incident_id,
        "hive_id": request.hive_id,
        "hive_name": hive.name,
        "reason": request.reason,
        "instructions": request.instructions,
        "priority": request.priority,
        "status": request.status,
        "operational_return": request.operational_return,
        "due_at": _date(request.due_at),
        "requested_at": _date(request.created_at),
        "acknowledged_at": _date(request.acknowledged_at),
        "declared_at": _date(request.declared_at),
        "supervisor": (supervisor.full_name or supervisor.email) if supervisor else "Superviseur I-BEE",
    }
    # The conversation remains optional for requests created before the
    # coordination module was introduced. New requests always create one in
    # the same transaction as the structured demand.
    from app.models.models import CoordinationConversation
    conversation = (await session.execute(
        select(CoordinationConversation.reference).where(
            CoordinationConversation.verification_request_id == request.id
        )
    )).scalar_one_or_none()
    result["conversation_reference"] = conversation
    if detailed:
        items = (await session.execute(
            select(LocalVerificationItem)
            .where(LocalVerificationItem.request_id == request.id)
            .order_by(LocalVerificationItem.display_order)
        )).scalars().all()
        declaration = (await session.execute(
            select(LocalVerificationDeclaration).where(LocalVerificationDeclaration.request_id == request.id)
        )).scalars().first()
        result["items"] = [{"id": item.id, "code": item.code, "label": item.label, "instruction": item.instruction, "required": item.required} for item in items]
        if declaration:
            responses = (await session.execute(
                select(LocalVerificationItemResponse).where(LocalVerificationItemResponse.declaration_id == declaration.id)
            )).scalars().all()
            result["declaration"] = {
                "overall_result": declaration.overall_result,
                "general_note": declaration.general_note,
                "verified_at": _date(declaration.verified_at),
                "declared_at": _date(declaration.declared_at),
                "responses": [{"item_id": response.item_id, "outcome": response.outcome, "comment": response.comment} for response in responses],
            }
    return result


async def _incident_payload(session: AsyncSession, incident: OperationalIncident, *, detailed: bool = False) -> dict[str, Any]:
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
        select(OperationalAnomaly).where(OperationalAnomaly.hive_id == incident.hive_id).order_by(OperationalAnomaly.created_at.desc())
    )).scalars().all()
    verifications = (await session.execute(
        select(LocalVerificationRequest).where(LocalVerificationRequest.incident_id == incident.id).order_by(LocalVerificationRequest.created_at.desc())
    )).scalars().all()
    interventions = (await session.execute(
        select(TechnicianIntervention).where(TechnicianIntervention.incident_code == incident.reference).order_by(TechnicianIntervention.created_at.desc())
    )).scalars().all()
    twin = (await session.execute(select(OperationalTwin).where(OperationalTwin.hive_id == incident.hive_id))).scalars().first()
    signals = (await session.execute(select(OperationalTwinSignal).where(OperationalTwinSignal.twin_id == twin.id))).scalars().all() if twin else []
    result.update({
        "anomalies": [await _anomaly_payload(session, row) for row in anomalies],
        "verifications": [await _verification_payload(session, row) for row in verifications],
        "interventions": [{"reference": row.reference, "status": row.status, "title": row.title, "priority": row.priority, "report": row.report} for row in interventions],
        "signals": [{"signal_type": row.signal_type, "state": row.current_state, "severity": row.local_severity, "observed_at": _date(row.last_observed_at)} for row in signals],
        "history": await _history(session, incident.id),
    })
    return result


async def _farmer_access(request: LocalVerificationRequest, current: dict, session: AsyncSession) -> None:
    if current.get("is_pending") or current.get("role") not in {"user", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Accès apiculteur requis")
    hive = await _hive_or_404(session, request.hive_id)
    if current["role"] == "user" and hive.apiculteur_id != current.get("apiculteur_id"):
        raise HTTPException(status_code=403, detail="Cette ruche ne fait pas partie de votre coopérative")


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
async def create_anomaly_from_event(event_id: int, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    event = await session.get(OperationalTwinEvent, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Événement Twin introuvable")
    twin = await session.get(OperationalTwin, event.twin_id)
    if twin is None:
        raise HTTPException(status_code=409, detail="Le Twin associé est introuvable")
    existing = (await session.execute(select(OperationalAnomaly).where(OperationalAnomaly.twin_event_id == event.id))).scalars().first()
    if existing:
        return await _anomaly_payload(session, existing)
    anomaly = OperationalAnomaly(
        code=_reference("ANOM", event.id), hive_id=twin.hive_id, twin_event_id=event.id,
        source_event_id=event.source_event_id, signal_type=event.signal_type,
        observed_value=event.new_value, observed_at=event.observed_at,
        severity=event.severity, reason_code=(event.reason_codes or [event.event_type])[0],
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
    """Open a qualification dossier from the signal currently projected in a Twin."""
    twin = (await session.execute(select(OperationalTwin).where(OperationalTwin.hive_id == hive_id))).scalars().first()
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
        .where(OperationalTwinEvent.twin_id == twin.id, OperationalTwinEvent.signal_type == signal.signal_type)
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
async def qualify_anomaly(code: str, request: NoteRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    anomaly = (await session.execute(select(OperationalAnomaly).where(OperationalAnomaly.code == code))).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    service.qualify_anomaly(anomaly, request.note)
    anomaly.qualified_by_id = current["user_id"]
    session.add(anomaly)
    await session.commit()
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/{code}/false-positive")
async def false_positive(code: str, request: NoteRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    anomaly = (await session.execute(select(OperationalAnomaly).where(OperationalAnomaly.code == code))).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    service.mark_false_positive(anomaly, request.note)
    anomaly.qualified_by_id = current["user_id"]
    session.add(anomaly)
    await session.commit()
    return await _anomaly_payload(session, anomaly)


@supervisor_router.post("/anomalies/{code}/incidents", status_code=201)
async def create_incident(code: str, request: IncidentCreateRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    anomaly = (await session.execute(select(OperationalAnomaly).where(OperationalAnomaly.code == code))).scalars().first()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomalie introuvable")
    if anomaly.status != "QUALIFIED":
        raise HTTPException(status_code=409, detail="Une anomalie doit être qualifiée avant la création d'un incident")
    incident = OperationalIncident(
        reference=_reference("INC"), hive_id=anomaly.hive_id, primary_anomaly_id=anomaly.id,
        supervisor_id=current["user_id"], title=request.title.strip(), priority=request.priority,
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
    rows = (await session.execute(select(OperationalIncident).order_by(OperationalIncident.updated_at.desc()))).scalars().all()
    return {"items": [await _incident_payload(session, row) for row in rows]}


@supervisor_router.get("/incidents/{reference}")
async def incident_detail(reference: str, session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.get("/verifications")
async def list_supervisor_verifications(
    hive_id: int | None = None,
    status: str | None = None,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """Return persisted local-verification work without exposing farmer-only data."""
    statement = select(LocalVerificationRequest).order_by(LocalVerificationRequest.updated_at.desc())
    if hive_id is not None:
        statement = statement.where(LocalVerificationRequest.hive_id == hive_id)
    if status:
        statement = statement.where(LocalVerificationRequest.status == status)
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [await _verification_payload(session, row, detailed=True) for row in rows]}


@supervisor_router.post("/incidents/{reference}/configure")
async def configure_incident(reference: str, request: IncidentConfigureRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    change = service.configure_incident(incident, request.priority, request.instructions)
    await _write_history(session, incident, current["user_id"], change.event_type, change.details)
    session.add(incident)
    await session.commit()
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.post("/incidents/{reference}/interventions", status_code=201)
async def create_intervention(reference: str, request: InterventionCreateRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    technician = await session.get(User, request.technician_id)
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    if technician is None or technician.role != UserRole.TECHNICIAN:
        raise HTTPException(status_code=422, detail="Le technicien sélectionné est invalide")
    intervention = TechnicianIntervention(
        reference=_reference("INT"), hive_id=incident.hive_id, technician_id=technician.id,
        supervisor_id=current["user_id"], incident_code=incident.reference, title=request.title.strip(),
        summary=request.summary.strip(), instruction=request.instruction.strip() if request.instruction else incident.instructions,
        priority=request.priority,
    )
    incident.status = "IN_PROGRESS"
    incident.version += 1
    incident.updated_at = utcnow()
    session.add(intervention)
    await _write_history(session, incident, current["user_id"], "TECHNICAL_INTERVENTION_CREATED", {"reference": intervention.reference, "technician_id": technician.id})
    await session.commit()
    return {"reference": intervention.reference, "status": intervention.status}


@supervisor_router.post("/incidents/{reference}/local-verifications", status_code=201)
async def request_local_verification(reference: str, request: VerificationCreateRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    hive = await _hive_or_404(session, incident.hive_id)
    farmer = (await session.execute(select(User).where(User.apiculteur_id == hive.apiculteur_id, User.role == UserRole.USER, User.is_pending.is_(False)))).scalars().first()
    if farmer is None:
        raise HTTPException(status_code=409, detail="Aucun compte apiculteur actif n'est associé à cette ruche")
    anomaly = (await session.execute(select(OperationalAnomaly).where(OperationalAnomaly.code == request.anomaly_code))).scalars().first() if request.anomaly_code else None
    verification = LocalVerificationRequest(
        reference=_reference("VER"), incident_id=incident.id, hive_id=hive.id,
        anomaly_id=anomaly.id if anomaly else None, requested_by_id=current["user_id"], assigned_farmer_id=farmer.id,
        reason=request.reason.strip(), instructions=request.instructions.strip() if request.instructions else None,
        priority=request.priority, due_at=request.due_at,
    )
    session.add(verification)
    await session.flush()
    for order, item in enumerate(request.items):
        session.add(LocalVerificationItem(request_id=verification.id, code=item.code, label=item.label, instruction=item.instruction, required=item.required, display_order=order))
    conversation = await create_verification_conversation(
        session,
        verification=verification,
        incident=incident,
        supervisor_id=current["user_id"],
        farmer_id=farmer.id,
        signal_type=anomaly.signal_type if anomaly else None,
        initial_message=request.initial_message or request.instructions or request.reason,
    )
    incident.status = "IN_PROGRESS"
    incident.version += 1
    incident.updated_at = utcnow()
    await _write_history(session, incident, current["user_id"], "LOCAL_VERIFICATION_REQUESTED", {
        "reference": verification.reference,
        "farmer_id": farmer.id,
        "conversation": conversation.reference,
    })
    await session.commit()
    return await _verification_payload(session, verification, detailed=True)


@supervisor_router.post("/verifications/{reference}/review")
async def review_verification(reference: str, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    verification = (await session.execute(select(LocalVerificationRequest).where(LocalVerificationRequest.reference == reference))).scalars().first()
    if verification is None:
        raise HTTPException(status_code=404, detail="Vérification introuvable")
    incident = await session.get(OperationalIncident, verification.incident_id)

    # A human declaration is evidence only. The operational outcome is derived
    # from a fresh, reliable IoT projection made after that declaration.
    twin = (await session.execute(select(OperationalTwin).where(OperationalTwin.hive_id == verification.hive_id))).scalars().first()
    projected_after_declaration = (
        twin is not None
        and twin.last_projected_at is not None
        and verification.declared_at is not None
        and twin.last_projected_at >= verification.declared_at
    )
    if not projected_after_declaration:
        raise HTTPException(
            status_code=409,
            detail="Aucune nouvelle observation IoT admissible n'a encore confirmé le retour opérationnel.",
        )
    confirmed = twin.global_severity == "NORMAL"
    change = service.review_local_verification(verification, confirmed)
    if incident:
        incident.operational_return = "CONFIRMED" if confirmed else "NOT_CONFIRMED"
        incident.updated_at = utcnow()
    conversation = await find_verification_conversation(session, verification.id)
    add_system_message(
        session,
        conversation=conversation,
        body=(
            "Le retour opérationnel est confirmé par une nouvelle observation IoT admissible."
            if confirmed else "Les nouvelles observations IoT ne confirment pas encore le retour opérationnel."
        ),
    )
    if conversation:
        notify(
            session,
            recipient_id=conversation.farmer_id,
            kind="OPERATIONAL_RETURN_REVIEWED",
            title="Résultat opérationnel analysé",
            body="Le superviseur a comparé votre déclaration avec les nouvelles observations IoT.",
            conversation=conversation,
            incident_id=incident.id if incident else None,
            verification_id=verification.id,
        )
    await _write_history(session, incident, current["user_id"], change.event_type, {
        **change.details,
        "verification": verification.reference,
        "twin_revision": twin.revision,
        "twin_projected_at": twin.last_projected_at.isoformat(),
        "global_severity": twin.global_severity,
    })
    session.add(verification)
    await session.commit()
    return await _verification_payload(session, verification, detailed=True)


@supervisor_router.post("/incidents/{reference}/validate-resolution")
async def validate_resolution(reference: str, request: ResolutionRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    verification = (await session.execute(select(LocalVerificationRequest).where(LocalVerificationRequest.reference == request.verification_reference))).scalars().first()
    if incident is None or verification is None or verification.incident_id != incident.id:
        raise HTTPException(status_code=404, detail="Incident ou vérification introuvable")
    change = service.validate_resolution(incident, verification)
    await _write_history(session, incident, current["user_id"], change.event_type, change.details)
    session.add(incident)
    await session.commit()
    return await _incident_payload(session, incident, detailed=True)


@supervisor_router.post("/incidents/{reference}/close")
async def close_incident(reference: str, request: CloseRequest, current: dict = Depends(require_supervisor_access), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    incident = (await session.execute(select(OperationalIncident).where(OperationalIncident.reference == reference))).scalars().first()
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident introuvable")
    active_count = (await session.execute(
        select(TechnicianIntervention).where(TechnicianIntervention.incident_code == incident.reference, TechnicianIntervention.status.in_(ACTIVE_INTERVENTION_STATUSES))
    )).scalars().all()
    change = service.close_incident(incident, len(active_count), request.expected_version)
    await _write_history(session, incident, current["user_id"], change.event_type, change.details)
    session.add(incident)
    await session.commit()
    return await _incident_payload(session, incident, detailed=True)


@farmer_router.get("/local-verifications")
async def farmer_verifications(current: dict = Depends(get_current_user), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    if current.get("is_pending") or current.get("role") not in {"user", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Accès apiculteur requis")
    statement = select(LocalVerificationRequest).order_by(LocalVerificationRequest.updated_at.desc())
    if current["role"] not in {"admin", "superuser"}:
        # A request concerns a hive. Several active accounts may belong to the
        # same apiculteur, so visibility follows the hive owner rather than the
        # incidental account selected when the request was created.
        statement = (
            statement
            .join(Hive, Hive.id == LocalVerificationRequest.hive_id)
            .where(Hive.apiculteur_id == current.get("apiculteur_id"))
        )
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [await _verification_payload(session, row) for row in rows]}


@farmer_router.get("/local-verifications/{reference}")
async def farmer_verification_detail(reference: str, current: dict = Depends(get_current_user), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    request = (await session.execute(select(LocalVerificationRequest).where(LocalVerificationRequest.reference == reference))).scalars().first()
    if request is None:
        raise HTTPException(status_code=404, detail="Vérification introuvable")
    await _farmer_access(request, current, session)
    return await _verification_payload(session, request, detailed=True)


@farmer_router.post("/local-verifications/{reference}/acknowledge")
async def acknowledge_verification(reference: str, current: dict = Depends(get_current_user), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    request = (await session.execute(select(LocalVerificationRequest).where(LocalVerificationRequest.reference == reference))).scalars().first()
    if request is None:
        raise HTTPException(status_code=404, detail="Vérification introuvable")
    await _farmer_access(request, current, session)
    incident = await session.get(OperationalIncident, request.incident_id)
    change = service.acknowledge_local_verification(request)
    conversation = await find_verification_conversation(session, request.id)
    add_system_message(session, conversation=conversation, body="L'apiculteur a pris en compte la demande de vérification locale.")
    if conversation:
        notify(
            session,
            recipient_id=conversation.supervisor_id,
            kind="LOCAL_VERIFICATION_ACKNOWLEDGED",
            title="Demande prise en compte",
            body=f"La vérification {request.reference} a été prise en compte par l'apiculteur.",
            conversation=conversation,
            incident_id=request.incident_id,
            verification_id=request.id,
        )
    await _write_history(session, incident, current["user_id"], change.event_type, {"verification": request.reference})
    session.add(request)
    await session.commit()
    return await _verification_payload(session, request, detailed=True)


@farmer_router.post("/local-verifications/{reference}/declare", status_code=201)
async def declare_verification(reference: str, payload: VerificationDeclareRequest, current: dict = Depends(get_current_user), session: AsyncSession = Depends(get_session)) -> dict[str, Any]:
    request = (await session.execute(select(LocalVerificationRequest).where(LocalVerificationRequest.reference == reference))).scalars().first()
    if request is None:
        raise HTTPException(status_code=404, detail="Vérification introuvable")
    await _farmer_access(request, current, session)
    items = (await session.execute(select(LocalVerificationItem).where(LocalVerificationItem.request_id == request.id))).scalars().all()
    item_ids = {item.id for item in items}
    response_ids = {response.item_id for response in payload.responses}
    required_ids = {item.id for item in items if item.required}
    if not required_ids.issubset(response_ids) or not response_ids.issubset(item_ids):
        raise HTTPException(status_code=422, detail="Les réponses ne correspondent pas aux éléments requis")
    service.declare_local_verification(request)
    declaration = LocalVerificationDeclaration(
        request_id=request.id, declared_by_id=current["user_id"], overall_result=payload.overall_result,
        general_note=payload.general_note.strip() if payload.general_note else None, verified_at=payload.verified_at,
    )
    session.add(declaration)
    await session.flush()
    for answer in payload.responses:
        session.add(LocalVerificationItemResponse(declaration_id=declaration.id, item_id=answer.item_id, outcome=answer.outcome, comment=answer.comment.strip() if answer.comment else None))
    incident = await session.get(OperationalIncident, request.incident_id)
    conversation = await find_verification_conversation(session, request.id)
    add_system_message(
        session,
        conversation=conversation,
        body="L'apiculteur a déclaré le résultat de la vérification. Cette preuve humaine n'a pas modifié le Twin.",
    )
    if conversation:
        notify(
            session,
            recipient_id=conversation.supervisor_id,
            kind="LOCAL_VERIFICATION_DECLARED",
            title="Résultat de vérification déclaré",
            body=f"Une preuve humaine est disponible pour {request.reference}. Les observations IoT restent la source du retour opérationnel.",
            conversation=conversation,
            incident_id=request.incident_id,
            verification_id=request.id,
        )
    await _write_history(session, incident, current["user_id"], "LOCAL_VERIFICATION_DECLARED", {"verification": request.reference, "result": payload.overall_result})
    session.add(request)
    await session.commit()
    return await _verification_payload(session, request, detailed=True)
