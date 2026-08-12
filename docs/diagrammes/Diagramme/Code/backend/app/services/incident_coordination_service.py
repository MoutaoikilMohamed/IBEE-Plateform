"""Business transitions for anomaly, incident and local-verification coordination."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException

from app.models.models import LocalVerificationRequest, OperationalAnomaly, OperationalIncident


ACTIVE_INTERVENTION_STATUSES = {"ASSIGNED", "ACCEPTED", "IN_PROGRESS", "BLOCKED", "PENDING_VALIDATION"}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class IncidentChange:
    event_type: str
    details: dict


class IncidentCoordinationService:
    """Keeps human workflow transitions out of FastAPI routes.

    Operational observations remain the source of truth for the Twin.  This
    service only coordinates the human response around an already projected
    anomaly.
    """

    def qualify_anomaly(self, anomaly: OperationalAnomaly, note: str) -> IncidentChange:
        if anomaly.status in {"FALSE_POSITIVE", "INCIDENT_CREATED", "RESOLVED"}:
            raise HTTPException(status_code=409, detail="Cette anomalie ne peut plus être qualifiée")
        anomaly.status = "QUALIFIED"
        anomaly.qualification_note = note.strip()
        anomaly.qualified_at = utcnow()
        anomaly.updated_at = utcnow()
        return IncidentChange("ANOMALY_QUALIFIED", {"note": anomaly.qualification_note})

    def mark_false_positive(self, anomaly: OperationalAnomaly, reason: str) -> IncidentChange:
        if anomaly.status == "INCIDENT_CREATED":
            raise HTTPException(status_code=409, detail="Une anomalie déjà liée à un incident ne peut pas devenir un faux positif")
        if not reason.strip():
            raise HTTPException(status_code=422, detail="Un motif de faux positif est obligatoire")
        anomaly.status = "FALSE_POSITIVE"
        anomaly.false_positive_reason = reason.strip()
        anomaly.qualified_at = utcnow()
        anomaly.updated_at = utcnow()
        return IncidentChange("ANOMALY_FALSE_POSITIVE", {"reason": anomaly.false_positive_reason})

    def configure_incident(self, incident: OperationalIncident, priority: str, instructions: str | None) -> IncidentChange:
        if incident.status == "CLOSED":
            raise HTTPException(status_code=409, detail="Un incident clôturé ne peut pas être modifié")
        incident.priority = priority
        incident.instructions = instructions.strip() if instructions else None
        incident.version += 1
        incident.updated_at = utcnow()
        return IncidentChange("INCIDENT_CONFIGURED", {"priority": priority})

    def acknowledge_local_verification(self, request: LocalVerificationRequest) -> IncidentChange:
        if request.status != "REQUESTED":
            raise HTTPException(status_code=409, detail="Seule une demande nouvelle peut être prise en compte")
        request.status = "ACKNOWLEDGED"
        request.acknowledged_at = utcnow()
        request.updated_at = utcnow()
        return IncidentChange("LOCAL_VERIFICATION_ACKNOWLEDGED", {})

    def declare_local_verification(self, request: LocalVerificationRequest) -> IncidentChange:
        if request.status != "ACKNOWLEDGED":
            raise HTTPException(status_code=409, detail="La demande doit être prise en compte avant la déclaration")
        request.status = "DECLARED"
        request.declared_at = utcnow()
        request.updated_at = utcnow()
        return IncidentChange("LOCAL_VERIFICATION_DECLARED", {"operational_return": "PENDING"})

    def review_local_verification(self, request: LocalVerificationRequest, confirmed: bool) -> IncidentChange:
        if request.status != "DECLARED":
            raise HTTPException(status_code=409, detail="Seule une déclaration finale peut être revue")
        request.status = "VERIFIED" if confirmed else "ISSUE_PERSISTS"
        request.operational_return = "CONFIRMED" if confirmed else "NOT_CONFIRMED"
        request.reviewed_at = utcnow()
        request.updated_at = utcnow()
        return IncidentChange("OPERATIONAL_RETURN_CONFIRMED" if confirmed else "OPERATIONAL_ISSUE_PERSISTS", {
            "operational_return": request.operational_return,
        })

    def validate_resolution(self, incident: OperationalIncident, request: LocalVerificationRequest | None) -> IncidentChange:
        if request is None or request.operational_return != "CONFIRMED":
            raise HTTPException(status_code=409, detail="Retour opérationnel non confirmé")
        incident.cause_treated = True
        incident.operational_return = "CONFIRMED"
        incident.status = "RESOLUTION_VALIDATED"
        incident.version += 1
        incident.updated_at = utcnow()
        return IncidentChange("INCIDENT_RESOLUTION_VALIDATED", {"verification": request.reference})

    def close_incident(self, incident: OperationalIncident, active_interventions: int, expected_version: int) -> IncidentChange:
        blockers: list[str] = []
        if expected_version != incident.version:
            blockers.append("L'incident a été modifié par un autre utilisateur")
        if not incident.cause_treated:
            blockers.append("La cause n'a pas été marquée comme traitée")
        if incident.operational_return != "CONFIRMED":
            blockers.append("Retour opérationnel non confirmé")
        if active_interventions:
            blockers.append("Une intervention est encore en cours")
        if blockers:
            raise HTTPException(status_code=409, detail={"message": "Clôture impossible", "blockers": blockers})
        incident.status = "CLOSED"
        incident.closed_at = utcnow()
        incident.version += 1
        incident.updated_at = utcnow()
        return IncidentChange("INCIDENT_CLOSED", {})
