"""Business transitions for supervisor-owned operational incidents."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException

from app.models.models import OperationalAnomaly, OperationalIncident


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

    def close_incident(self, incident: OperationalIncident, expected_version: int) -> IncidentChange:
        blockers: list[str] = []
        if expected_version != incident.version:
            blockers.append("L'incident a été modifié par un autre utilisateur")
        if incident.status == "CLOSED":
            blockers.append("L'incident est déjà clôturé")
        if blockers:
            raise HTTPException(status_code=409, detail={"message": "Clôture impossible", "blockers": blockers})
        incident.cause_treated = True
        incident.operational_return = "SUPERVISOR_CONFIRMED"
        incident.status = "CLOSED"
        incident.closed_at = utcnow()
        incident.version += 1
        incident.updated_at = utcnow()
        return IncidentChange("INCIDENT_CLOSED", {})
