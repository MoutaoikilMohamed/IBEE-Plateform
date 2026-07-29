"""Business transitions for the technician field-work lifecycle."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException

from app.models.models import TechnicianIntervention


ASSIGNED = "ASSIGNED"
ACCEPTED = "ACCEPTED"
IN_PROGRESS = "IN_PROGRESS"
BLOCKED = "BLOCKED"
PENDING_VALIDATION = "PENDING_VALIDATION"
REFUSED = "REFUSED"
COMPLETED = "COMPLETED"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class InterventionChange:
    event_type: str
    message: str
    previous_status: str
    next_status: str


class TechnicianInterventionService:
    """Keeps field-work state transitions in one auditable place."""

    def accept(self, intervention: TechnicianIntervention) -> InterventionChange:
        return self._transition(intervention, {ASSIGNED}, ACCEPTED, "ACCEPTED", "Intervention acceptée par le technicien.")

    def refuse(self, intervention: TechnicianIntervention, reason: str) -> InterventionChange:
        self._require_text(reason, "Le motif de refus est obligatoire")
        return self._transition(intervention, {ASSIGNED}, REFUSED, "REFUSED", f"Intervention refusée : {reason.strip()}")

    def start(self, intervention: TechnicianIntervention) -> InterventionChange:
        return self._transition(intervention, {ACCEPTED}, IN_PROGRESS, "STARTED", "Arrivée confirmée. Intervention démarrée.")

    def record_diagnosis(self, intervention: TechnicianIntervention, diagnosis: str, action_taken: str) -> InterventionChange:
        self._require_text(diagnosis, "Le diagnostic est obligatoire")
        self._require_text(action_taken, "L'action technique est obligatoire")
        if intervention.status != IN_PROGRESS:
            self._invalid(intervention, "enregistrer un diagnostic")
        intervention.diagnosis = diagnosis.strip()
        intervention.action_taken = action_taken.strip()
        intervention.updated_at = utcnow()
        return InterventionChange("DIAGNOSIS_RECORDED", "Diagnostic et action technique enregistrés.", IN_PROGRESS, IN_PROGRESS)

    def add_progress(self, intervention: TechnicianIntervention, message: str) -> InterventionChange:
        self._require_text(message, "La mise à jour d'avancement est obligatoire")
        if intervention.status not in {IN_PROGRESS, BLOCKED}:
            self._invalid(intervention, "mettre à jour l'avancement")
        intervention.updated_at = utcnow()
        return InterventionChange("PROGRESS_UPDATED", message.strip(), intervention.status, intervention.status)

    def block(self, intervention: TechnicianIntervention, reason: str) -> InterventionChange:
        self._require_text(reason, "Le motif du blocage est obligatoire")
        change = self._transition(intervention, {IN_PROGRESS}, BLOCKED, "BLOCKED", f"Intervention bloquée : {reason.strip()}")
        intervention.blockage_reason = reason.strip()
        return change

    def resume(self, intervention: TechnicianIntervention) -> InterventionChange:
        change = self._transition(intervention, {BLOCKED}, IN_PROGRESS, "RESUMED", "Blocage levé. Intervention reprise.")
        intervention.blockage_reason = None
        return change

    def submit_report(self, intervention: TechnicianIntervention, report: str) -> InterventionChange:
        self._require_text(report, "Le compte rendu est obligatoire")
        if not intervention.diagnosis or not intervention.action_taken:
            raise HTTPException(status_code=422, detail="Le diagnostic et l'action technique doivent être enregistrés avant le compte rendu")
        change = self._transition(
            intervention,
            {IN_PROGRESS},
            PENDING_VALIDATION,
            "REPORT_SUBMITTED",
            "Compte rendu transmis au superviseur pour vérification.",
        )
        intervention.report = report.strip()
        intervention.reported_at = utcnow()
        return change

    def _transition(
        self,
        intervention: TechnicianIntervention,
        allowed: set[str],
        next_status: str,
        event_type: str,
        message: str,
    ) -> InterventionChange:
        previous = intervention.status
        if previous not in allowed:
            self._invalid(intervention, event_type.lower())
        intervention.status = next_status
        intervention.updated_at = utcnow()
        if next_status == ACCEPTED:
            intervention.accepted_at = intervention.updated_at
        elif next_status == IN_PROGRESS and event_type == "STARTED":
            intervention.started_at = intervention.updated_at
        return InterventionChange(event_type, message, previous, next_status)

    @staticmethod
    def _require_text(value: str, detail: str) -> None:
        if not value or not value.strip():
            raise HTTPException(status_code=422, detail=detail)

    @staticmethod
    def _invalid(intervention: TechnicianIntervention, action: str) -> None:
        raise HTTPException(
            status_code=409,
            detail=f"Transition impossible : l'intervention est {intervention.status} et ne peut pas {action}",
        )
