from __future__ import annotations

"""Read and simulation API for the operational Supervisor cockpit."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.supervisor_access import require_supervisor_access
from app.core.dependencies import get_current_user, scope_to_apiculteur
from app.db.engine import get_session
from app.domain.operational_decision import OperationalDecisionPolicy
from app.domain.operational_observation_command import OperationalObservationCommand, OperationalSignal, RadioContext
from app.models.models import (
    Apiculteur,
    Device,
    Hive,
    OperationalDecisionTrace,
    OperationalProfile,
    OperationalTwin,
    OperationalTwinAnnotation,
    OperationalTwinEvent,
    OperationalTwinSignal,
    ProcessedOperationalEvent,
    Measurement,
    User,
)
from app.services.operational_decision_policy import OperationalDecisionPolicyService
from app.services.operational_signal_admissibility_service import OperationalSignalAdmissibilityService


router = APIRouter(dependencies=[Depends(require_supervisor_access)])
apiculteur_operational_twin_router = APIRouter()

SIGNAL_TYPES = (
    "HIVE_AT_REFERENCE",
    "LID_CLOSED",
    "MAIN_POWER_PRESENT",
    "BACKUP_POWER_AVAILABLE",
    "INSIDE_GEOFENCE",
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class OperationalSimulationSignal(BaseModel):
    signal_type: Literal[
        "HIVE_AT_REFERENCE",
        "LID_CLOSED",
        "MAIN_POWER_PRESENT",
        "BACKUP_POWER_AVAILABLE",
        "INSIDE_GEOFENCE",
    ]
    value: bool | None
    acquisition_status: Literal["OK", "DISCONNECTED", "FAULT", "DEFAULTED", "UNKNOWN"] = "OK"


class OperationalSimulationRequest(BaseModel):
    signals: list[OperationalSimulationSignal] = Field(min_length=5, max_length=5)
    lid_open_duration_minutes: float | None = Field(default=None, ge=0, le=1440)

    @model_validator(mode="after")
    def requires_exact_operational_signal_set(self) -> "OperationalSimulationRequest":
        types = {signal.signal_type for signal in self.signals}
        if types != set(SIGNAL_TYPES):
            raise ValueError("Les cinq signaux operationnels sont obligatoires exactement une fois")
        return self


class OperationalAnnotationCreateRequest(BaseModel):
    category: Literal["OBSERVATION", "ACTION_REQUISE", "INFORMATION", "INSPECTION"] = "OBSERVATION"
    text: str = Field(min_length=1, max_length=2000)
    visibility: Literal["APICULTEUR_SUPERVISEUR", "SUPERVISEUR", "ADMINISTRATION"] = "APICULTEUR_SUPERVISEUR"
    status: Literal["OUVERTE", "PLANIFIEE", "RESOLUE"] = "OUVERTE"


@router.get("/twins/{hive_id}/annotations")
async def operational_twin_annotations(
    hive_id: int,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    twin = (await session.execute(
        select(OperationalTwin).where(OperationalTwin.hive_id == hive_id)
    )).scalars().first()
    if twin is None:
        raise HTTPException(status_code=404, detail="Operational Twin introuvable")

    annotations = (await session.execute(
        select(OperationalTwinAnnotation)
        .where(OperationalTwinAnnotation.hive_id == hive_id)
        .order_by(OperationalTwinAnnotation.created_at.desc())
    )).scalars().all()
    return {"annotations": [_annotation_payload(annotation) for annotation in annotations]}


@router.post("/twins/{hive_id}/annotations", status_code=201)
async def create_operational_twin_annotation(
    hive_id: int,
    request: OperationalAnnotationCreateRequest,
    current: dict = Depends(require_supervisor_access),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    twin = (await session.execute(
        select(OperationalTwin).where(OperationalTwin.hive_id == hive_id)
    )).scalars().first()
    if twin is None:
        raise HTTPException(status_code=404, detail="Operational Twin introuvable")

    author_user = await session.get(User, current["user_id"])
    author_name = (author_user.full_name or author_user.email) if author_user else current["email"]
    annotation = OperationalTwinAnnotation(
        hive_id=hive_id,
        author_id=current["user_id"],
        author=author_name,
        category=request.category,
        text=request.text.strip(),
        visibility=request.visibility,
        status=request.status,
    )
    session.add(annotation)
    await session.commit()
    await session.refresh(annotation)
    return _annotation_payload(annotation)


def _signal_payload(signal: OperationalTwinSignal) -> dict[str, Any]:
    return {
        "id": signal.id,
        "signal_type": signal.signal_type,
        "current_state": signal.current_state,
        "acquisition_status": signal.acquisition_status,
        "admissible": signal.admissible,
        "local_state": signal.local_state,
        "local_severity": signal.local_severity,
        "last_observed_at": signal.last_observed_at,
        "last_changed_at": signal.last_changed_at,
    }


def _event_payload(event: OperationalTwinEvent, hive_name: str | None = None) -> dict[str, Any]:
    return {
        "id": event.id,
        "projection_id": event.projection_id,
        "event_type": event.event_type,
        "signal_type": event.signal_type,
        "previous_value": event.previous_value,
        "new_value": event.new_value,
        "severity": event.severity,
        "reason_codes": event.reason_codes,
        "source_event_id": event.source_event_id,
        "observed_at": event.observed_at,
        "projected_at": event.projected_at,
        "hive_name": hive_name,
    }


def _annotation_visibility(visibility: str) -> str:
    """Expose les anciennes annotations avec le vocabulaire superviseur actuel."""
    return {
        "APICULTEUR_TECHNICIEN": "APICULTEUR_SUPERVISEUR",
        "TECHNICIEN": "SUPERVISEUR",
    }.get(visibility, visibility)


def _annotation_payload(annotation: OperationalTwinAnnotation) -> dict[str, Any]:
    return {
        "id": annotation.id,
        "hive_id": annotation.hive_id,
        "author": annotation.author,
        "category": annotation.category,
        "text": annotation.text,
        "visibility": _annotation_visibility(annotation.visibility),
        "status": annotation.status,
        "created_at": annotation.created_at,
    }


def _decision_payload(trace: OperationalDecisionTrace, hive_name: str | None = None) -> dict[str, Any]:
    return {
        "id": trace.id,
        "hive_id": trace.hive_id,
        "hive_name": hive_name,
        "source_event_id": trace.source_event_id,
        "global_severity": trace.global_severity,
        "primary_reasons": trace.primary_reasons,
        "policy_version": trace.policy_version,
        "observed_at": trace.observed_at,
        "evaluated_at": trace.evaluated_at,
        "local_decisions": {
            "energy": {"state": trace.energy_state, "severity": trace.energy_severity},
            "position": {"state": trace.position_state, "severity": trace.position_severity},
            "lid": {"state": trace.lid_state, "severity": trace.lid_severity},
        },
    }


async def _processed_operational_event_for_decision(
    session: AsyncSession,
    trace: OperationalDecisionTrace,
) -> ProcessedOperationalEvent | None:
    """Find the persisted idempotency reservation without guessing its source."""
    source_identities = [
        f"{source}:{trace.source_event_id}"
        for source in ("chirpstack", "ttn", "internal_simulator")
    ]
    return (await session.execute(
        select(ProcessedOperationalEvent)
        .where(ProcessedOperationalEvent.source_identity.in_(source_identities))
    )).scalars().first()


def _source_from_processed_event(
    processed_event: ProcessedOperationalEvent | None,
) -> str | None:
    if processed_event is None:
        return None
    return processed_event.source_identity.partition(":")[0] or None


def _decision_rules_payload(trace: OperationalDecisionTrace) -> list[dict[str, Any]]:
    """Expose only local outcomes that are actually stored in the decision trace.

    The operational pipeline currently stores outcomes by domain, rather than a
    rule code and local reason.  Keeping those fields nullable avoids inventing
    a rule identifier such as POWER_001 for historical decisions.
    """
    return [
        {
            "domain": "energy",
            "label": "Décision locale — alimentation",
            "rule_code": None,
            "version": trace.policy_version,
            "state": trace.energy_state,
            "severity": trace.energy_severity,
            "reason": None,
            "evaluated_at": trace.evaluated_at,
        },
        {
            "domain": "position",
            "label": "Décision locale — position",
            "rule_code": None,
            "version": trace.policy_version,
            "state": trace.position_state,
            "severity": trace.position_severity,
            "reason": None,
            "evaluated_at": trace.evaluated_at,
        },
        {
            "domain": "lid",
            "label": "Décision locale — couvercle",
            "rule_code": None,
            "version": trace.policy_version,
            "state": trace.lid_state,
            "severity": trace.lid_severity,
            "reason": None,
            "evaluated_at": trace.evaluated_at,
        },
    ]


async def _decision_projection_events(
    session: AsyncSession,
    trace: OperationalDecisionTrace,
) -> list[OperationalTwinEvent]:
    return (await session.execute(
        select(OperationalTwinEvent)
        .where(
            OperationalTwinEvent.twin_id == trace.twin_id,
            OperationalTwinEvent.source_event_id == trace.source_event_id,
        )
        .order_by(OperationalTwinEvent.projected_at.asc())
    )).scalars().all()


async def _decision_detail_payload(
    session: AsyncSession,
    trace: OperationalDecisionTrace,
    hive_name: str | None,
) -> dict[str, Any]:
    processed_event = await _processed_operational_event_for_decision(session, trace)
    projection_events = await _decision_projection_events(session, trace)
    projected_at = projection_events[-1].projected_at if projection_events else None

    return {
        "decision": _decision_payload(trace, hive_name),
        "observation": {
            "source": _source_from_processed_event(processed_event),
            "source_event_id": trace.source_event_id,
            "observed_at": trace.observed_at,
            "received_at": processed_event.first_received_at if processed_event else None,
            "correlation_id": None,
            "signals": None,
            "detail_status": "PARTIAL",
        },
        "rules": _decision_rules_payload(trace),
        "projection": {
            "event_count": len(projection_events),
            "projected_at": projected_at,
            "events": [_event_payload(event, hive_name) for event in projection_events],
            "detail_status": "PERSISTED" if projection_events else "PARTIAL",
        },
        "availability": {
            "correlation_id": False,
            "observation_signals": False,
            "rule_codes": False,
            "local_rule_reasons": False,
            "idempotency": processed_event is not None,
            "projection_events": bool(projection_events),
        },
    }


async def _decision_trace_payload(
    session: AsyncSession,
    trace: OperationalDecisionTrace,
    hive_name: str | None,
) -> dict[str, Any]:
    processed_event = await _processed_operational_event_for_decision(session, trace)
    projection_events = await _decision_projection_events(session, trace)
    rules = _decision_rules_payload(trace)
    has_projection_events = bool(projection_events)
    partial_details = [
        "Le correlation_id et le payload détaillé de l'observation ne sont pas persistés dans la trace opérationnelle.",
        "Les codes et raisons des règles locales ne sont pas persistés ; seuls les résultats par domaine sont disponibles.",
        "Les étapes d'adaptation et de contrôles de cohérence ne disposent pas de trace détaillée persistée pour cette décision.",
    ]
    if processed_event is None:
        partial_details.append("La réservation d'idempotence associée n'est pas disponible dans les données persistées.")
    if not has_projection_events:
        partial_details.append("Aucun événement de projection détaillé n'est disponible pour cette décision.")

    return {
        "decision": _decision_payload(trace, hive_name),
        "partial": True,
        "missing_details": partial_details,
        "steps": [
            {
                "step": "CONSUMPTION",
                "label": "Événement consommé",
                "status": "PERSISTED",
                "occurred_at": trace.observed_at,
                "summary": "L'événement source et son instant d'observation sont enregistrés.",
                "details": {
                    "source": _source_from_processed_event(processed_event),
                    "source_event_id": trace.source_event_id,
                    "correlation_id": None,
                },
            },
            {
                "step": "ADAPTATION",
                "label": "Adaptation au contrat interne",
                "status": "DETAIL_NOT_PERSISTED",
                "occurred_at": None,
                "summary": "L'adaptateur opérationnel est exécuté par le pipeline ; son détail n'est pas conservé par décision.",
                "details": {},
            },
            {
                "step": "IDEMPOTENCY",
                "label": "Idempotence",
                "status": processed_event.status.upper() if processed_event else "DETAIL_NOT_PERSISTED",
                "occurred_at": processed_event.first_received_at if processed_event else None,
                "summary": (
                    "Réservation d'idempotence enregistrée."
                    if processed_event
                    else "Détail non persisté."
                ),
                "details": (
                    {
                        "status": processed_event.status,
                        "duplicate_count": processed_event.duplicate_count,
                        "last_received_at": processed_event.last_received_at,
                    }
                    if processed_event
                    else {}
                ),
            },
            {
                "step": "CONTROLS",
                "label": "Contrôles de cohérence",
                "status": "DETAIL_NOT_PERSISTED",
                "occurred_at": None,
                "summary": "Les contrôles temporels et d'admissibilité sont exécutés avant la décision ; leur résultat détaillé n'est pas conservé ici.",
                "details": {},
            },
            {
                "step": "RULES",
                "label": "Décisions locales évaluées",
                "status": "PERSISTED",
                "occurred_at": trace.evaluated_at,
                "summary": f"{len(rules)} résultats de domaine sont enregistrés.",
                "details": {"rules": rules},
            },
            {
                "step": "DECISION",
                "label": "Décision produite",
                "status": trace.global_severity,
                "occurred_at": trace.evaluated_at,
                "summary": "La décision finale et ses raisons principales sont enregistrées.",
                "details": {
                    "severity": trace.global_severity,
                    "primary_reasons": trace.primary_reasons,
                    "policy_version": trace.policy_version,
                },
            },
            {
                "step": "PROJECTION",
                "label": "Projection du Digital Shadow",
                "status": "PERSISTED" if has_projection_events else "DETAIL_PARTIAL",
                "occurred_at": projection_events[-1].projected_at if has_projection_events else None,
                "summary": (
                    f"{len(projection_events)} événement(s) de projection sont enregistrés."
                    if has_projection_events
                    else "La décision est persistée après la projection ; aucun événement de projection détaillé n'est enregistré."
                ),
                "details": {
                    "event_count": len(projection_events),
                    "event_types": [event.event_type for event in projection_events],
                },
            },
        ],
    }


async def _twin_payload(
    session: AsyncSession,
    twin: OperationalTwin,
    hive: Hive,
    *,
    event_limit: int = 40,
    beekeeper_name: str | None = None,
) -> dict[str, Any]:
    signals = (await session.execute(
        select(OperationalTwinSignal)
        .where(OperationalTwinSignal.twin_id == twin.id)
        .order_by(OperationalTwinSignal.signal_type)
    )).scalars().all()
    events = (await session.execute(
        select(OperationalTwinEvent)
        .where(OperationalTwinEvent.twin_id == twin.id)
        .order_by(OperationalTwinEvent.projected_at.desc())
        .limit(event_limit)
    )).scalars().all()
    latest_measurement = (await session.execute(
        select(Measurement)
        .join(Device, Device.id == Measurement.device_id)
        .where(Device.hive_id == twin.hive_id)
        .order_by(Measurement.id.desc())
        .limit(1)
    )).scalars().first()
    biological_measurement_fields = (
        latest_measurement.temperature_c if latest_measurement else None,
        latest_measurement.humidity_pct if latest_measurement else None,
        latest_measurement.weight_kg if latest_measurement else None,
        latest_measurement.battery_v if latest_measurement else None,
        latest_measurement.door_open if latest_measurement else None,
        latest_measurement.sound_level if latest_measurement else None,
    )
    return {
        "id": twin.id,
        "hive_id": twin.hive_id,
        "hive_name": hive.name,
        "beekeeper_name": beekeeper_name,
        "device_id": twin.device_id,
        "operational_profile_id": twin.operational_profile_id,
        "global_severity": twin.global_severity,
        "policy_version": twin.policy_version,
        "last_source_event_id": twin.last_source_event_id,
        "last_boot_id": twin.last_boot_id,
        "last_sequence_number": twin.last_sequence_number,
        "last_observed_at": twin.last_observed_at,
        "last_biological_observation_id": latest_measurement.id if latest_measurement else None,
        "last_biological_observed_at": latest_measurement.ts if latest_measurement else None,
        "biological_signal_summary": {
            "available": sum(value is not None for value in biological_measurement_fields),
            "total": len(biological_measurement_fields),
        } if latest_measurement else None,
        "last_projected_at": twin.last_projected_at,
        "revision": twin.revision,
        "signals": [_signal_payload(signal) for signal in signals],
        "events": [_event_payload(event, hive.name) for event in events],
    }


def _policy_catalog() -> list[dict[str, Any]]:
    return [
        {
            "id": "PowerDecision",
            "version": "operational-policy-v1",
            "description": "Evalue l'alimentation principale et la source de secours.",
            "inputs": ["MAIN_POWER_PRESENT", "BACKUP_POWER_AVAILABLE"],
            "outputs": ["energy_state", "energy_severity"],
            "rules": 4,
        },
        {
            "id": "PositionDecision",
            "version": "operational-policy-v1",
            "description": "Evalue la reference magnetique et la zone autorisee.",
            "inputs": ["HIVE_AT_REFERENCE", "INSIDE_GEOFENCE"],
            "outputs": ["position_state", "position_severity"],
            "rules": 4,
        },
        {
            "id": "LidDecision",
            "version": "operational-policy-v1",
            "description": "Evalue l'ouverture du couvercle avec sa duree connue.",
            "inputs": ["LID_CLOSED", "lid_open_duration"],
            "outputs": ["lid_state", "lid_severity"],
            "rules": 4,
        },
        {
            "id": "OperationalAggregation",
            "version": "operational-policy-v1",
            "description": "Agrege les decisions locales par priorite de severite.",
            "inputs": ["energy_severity", "position_severity", "lid_severity"],
            "outputs": ["global_severity"],
            "rules": 4,
        },
    ]


@router.get("/dashboard")
async def operational_dashboard(
    event_limit: int = Query(default=40, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """One read model for the operational Supervisor cockpit."""
    twin_rows = (await session.execute(
        select(OperationalTwin, Hive, Apiculteur)
        .join(Hive, Hive.id == OperationalTwin.hive_id)
        .join(Apiculteur, Apiculteur.id == Hive.apiculteur_id)
        .order_by(OperationalTwin.last_projected_at.desc())
    )).all()
    twins = [
        await _twin_payload(
            session,
            twin,
            hive,
            beekeeper_name=apiculteur.company_name,
        )
        for twin, hive, apiculteur in twin_rows
    ]

    hive_names = {hive.id: hive.name for _, hive, _ in twin_rows}
    events = (await session.execute(
        select(OperationalTwinEvent)
        .order_by(OperationalTwinEvent.projected_at.desc())
        .limit(event_limit)
    )).scalars().all()

    trend_since = _utcnow() - timedelta(hours=6)
    trend_transitions = (await session.execute(
        select(OperationalTwinEvent)
        .where(
            OperationalTwinEvent.event_type == "GLOBAL_SEVERITY_CHANGED",
            OperationalTwinEvent.projected_at >= trend_since,
        )
        .order_by(OperationalTwinEvent.projected_at.asc())
    )).scalars().all()

    decisions = (await session.execute(
        select(OperationalDecisionTrace)
        .order_by(OperationalDecisionTrace.evaluated_at.desc())
        .limit(event_limit)
    )).scalars().all()
    profiles = (await session.execute(
        select(OperationalProfile).order_by(OperationalProfile.name, OperationalProfile.version)
    )).scalars().all()
    severity_counts = Counter(twin.global_severity for twin, _, _ in twin_rows)
    incident_events = [event for event in events if event.severity in {"WARNING", "CRITICAL"}]
    event_twin_ids = {event.twin_id for event in events}
    event_twins = (await session.execute(
        select(OperationalTwin).where(OperationalTwin.id.in_(event_twin_ids))
    )).scalars().all() if event_twin_ids else []
    event_hive_names = {
        twin.id: hive_names.get(twin.hive_id)
        for twin in event_twins
    }

    return {
        "summary": {
            "twins_total": len(twins),
            "normal": severity_counts.get("NORMAL", 0),
            "degraded": severity_counts.get("DEGRADED", 0),
            "warning": severity_counts.get("WARNING", 0),
            "critical": severity_counts.get("CRITICAL", 0),
            "decisions_total": len(decisions),
            "incidents_open": len(incident_events),
        },
        "sources": [
            {"id": "chirpstack", "name": "ChirpStack", "transport": "Kafka", "contract": "chirpstack-uplink-v4", "adapter": "ChirpStackOperationalAdapter", "status": "configured"},
            {"id": "ttn", "name": "The Things Network", "transport": "MQTT", "contract": "ttn-v3-uplink-message", "adapter": "TtnOperationalAdapter", "status": "ready"},
        ],
        "contracts": [{
            "id": "ibee-operational-sensor-payload-v1",
            "version": "1.0.0",
            "signals": list(SIGNAL_TYPES),
            "status": "active",
        }],
        "profiles": [
            {"id": profile.id, "name": profile.name, "version": profile.version, "is_active": profile.is_active}
            for profile in profiles
        ],
        "policies": _policy_catalog(),
        "twins": twins,
        "events": [_event_payload(event, event_hive_names.get(event.twin_id)) for event in events],
        "trend_transitions": [_event_payload(event) for event in trend_transitions],
        "incidents": [_event_payload(event, event_hive_names.get(event.twin_id)) for event in incident_events],
        "decisions": [_decision_payload(trace, hive_names.get(trace.hive_id)) for trace in decisions],
    }


@router.get("/decisions")
async def operational_decisions(
    limit: int = Query(default=100, ge=1, le=250),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """Chronological, read-only list of persisted operational decisions."""
    rows = (await session.execute(
        select(OperationalDecisionTrace, Hive.name)
        .join(Hive, Hive.id == OperationalDecisionTrace.hive_id)
        .order_by(OperationalDecisionTrace.evaluated_at.desc())
        .limit(limit)
    )).all()
    return {
        "decisions": [
            _decision_payload(trace, hive_name)
            for trace, hive_name in rows
        ],
    }


@router.get("/decisions/{decision_id}")
async def operational_decision_detail(
    decision_id: int,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """Read-only explanation of the facts persisted for one decision."""
    row = (await session.execute(
        select(OperationalDecisionTrace, Hive.name)
        .join(Hive, Hive.id == OperationalDecisionTrace.hive_id)
        .where(OperationalDecisionTrace.id == decision_id)
    )).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Décision opérationnelle introuvable")
    trace, hive_name = row
    return await _decision_detail_payload(session, trace, hive_name)


@router.get("/decisions/{decision_id}/trace")
async def operational_decision_trace(
    decision_id: int,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """Read-only processing trace built solely from persisted evidence."""
    row = (await session.execute(
        select(OperationalDecisionTrace, Hive.name)
        .join(Hive, Hive.id == OperationalDecisionTrace.hive_id)
        .where(OperationalDecisionTrace.id == decision_id)
    )).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Décision opérationnelle introuvable")
    trace, hive_name = row
    return await _decision_trace_payload(session, trace, hive_name)


@router.get("/events/{source_event_id}")
async def operational_event_detail(
    source_event_id: str,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    decision = (await session.execute(
        select(OperationalDecisionTrace).where(OperationalDecisionTrace.source_event_id == source_event_id)
    )).scalars().first()
    if decision is None:
        raise HTTPException(status_code=404, detail="Evenement operationnel introuvable")
    twin = await session.get(OperationalTwin, decision.twin_id)
    hive = await session.get(Hive, decision.hive_id)
    events = (await session.execute(
        select(OperationalTwinEvent)
        .where(OperationalTwinEvent.source_event_id == source_event_id)
        .order_by(OperationalTwinEvent.projected_at)
    )).scalars().all()
    return {
        "decision": _decision_payload(decision, hive.name if hive else None),
        "twin": await _twin_payload(session, twin, hive) if twin and hive else None,
        "events": [_event_payload(event, hive.name if hive else None) for event in events],
    }


@router.post("/simulate")
async def simulate_operational_decision(
    request: OperationalSimulationRequest,
) -> dict[str, Any]:
    now = _utcnow()
    command = OperationalObservationCommand(
        device_eui="simulation-device",
        source="chirpstack",
        source_event_id="simulation",
        observed_at=now,
        received_at=now,
        sequence_number=0,
        boot_id="SIMULATION",
        firmware_version="simulation",
        signals=[OperationalSignal(**signal.model_dump()) for signal in request.signals],
        radio_context=RadioContext(),
        correlation_id="simulation",
    )
    admissibility = OperationalSignalAdmissibilityService().evaluate(command)
    outcome = OperationalDecisionPolicyService().evaluate(
        admissibility,
        OperationalDecisionPolicy(),
        lid_open_duration=(
            None if request.lid_open_duration_minutes is None
            else timedelta(minutes=request.lid_open_duration_minutes)
        ),
    )
    return {
        "simulation": True,
        "policy_version": outcome.policy_version,
        "signals": [
            {"signal_type": item.signal_type, "state": item.state, "admissible": item.admissible, "reason_code": item.reason_code}
            for item in admissibility.results
        ],
        "local_decisions": {
            "energy": {"state": outcome.energy.state, "severity": outcome.energy.severity.name},
            "position": {"state": outcome.position.state, "severity": outcome.position.severity.name},
            "lid": {"state": outcome.lid.state, "severity": outcome.lid.severity.name},
        },
        "global_severity": outcome.global_severity.name,
        "primary_reasons": outcome.primary_reasons,
    }


@apiculteur_operational_twin_router.get("/apiculteurs/{apiculteur_id}/operational-twins")
async def apiculteur_operational_twins(
    apiculteur_id: int,
    current_user: dict[str, Any] = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """Read-only operational projection scoped to the connected apiculteur."""
    if current_user.get("is_pending"):
        raise HTTPException(status_code=403, detail="Compte en attente d'approbation")
    scope_to_apiculteur(current_user, apiculteur_id)

    rows = (await session.execute(
        select(OperationalTwin, Hive, Apiculteur)
        .join(Hive, Hive.id == OperationalTwin.hive_id)
        .join(Apiculteur, Apiculteur.id == Hive.apiculteur_id)
        .where(Hive.apiculteur_id == apiculteur_id, Hive.deleted_at.is_(None))
        .order_by(OperationalTwin.last_projected_at.desc())
    )).all()

    twins = [
        await _twin_payload(session, twin, hive, beekeeper_name=apiculteur.company_name)
        for twin, hive, apiculteur in rows
    ]
    severities = Counter(twin["global_severity"] for twin in twins)
    return {
        "twins": twins,
        "summary": {
            "total": len(twins),
            "normal": severities.get("NORMAL", 0),
            "warning": severities.get("WARNING", 0) + severities.get("DEGRADED", 0),
            "critical": severities.get("CRITICAL", 0),
        },
    }
