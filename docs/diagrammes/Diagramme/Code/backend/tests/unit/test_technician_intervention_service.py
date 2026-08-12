import pytest
from fastapi import HTTPException

from app.models.models import TechnicianIntervention
from app.services.technician_intervention_service import (
    ACCEPTED,
    ASSIGNED,
    BLOCKED,
    IN_PROGRESS,
    PENDING_VALIDATION,
    TechnicianInterventionService,
)


def intervention(status=ASSIGNED):
    return TechnicianIntervention(
        reference="INT-TEST-001",
        hive_id=1,
        technician_id=7,
        incident_code="POWER_MAIN_ABSENT",
        title="Alimentation principale absente",
        summary="Test",
        status=status,
    )


def test_accept_then_start_is_valid():
    service = TechnicianInterventionService()
    item = intervention()
    assert service.accept(item).next_status == ACCEPTED
    assert service.start(item).next_status == IN_PROGRESS


def test_start_before_acceptance_is_rejected():
    with pytest.raises(HTTPException) as error:
        TechnicianInterventionService().start(intervention())
    assert error.value.status_code == 409


def test_refusal_requires_reason():
    with pytest.raises(HTTPException) as error:
        TechnicianInterventionService().refuse(intervention(), " ")
    assert error.value.status_code == 422


def test_block_resume_and_report_requires_field_work():
    service = TechnicianInterventionService()
    item = intervention(IN_PROGRESS)
    assert service.block(item, "Accès au site impossible").next_status == BLOCKED
    assert service.resume(item).next_status == IN_PROGRESS
    with pytest.raises(HTTPException):
        service.submit_report(item, "Compte rendu")
    service.record_diagnosis(item, "Fusible fondu", "Fusible remplacé")
    assert service.submit_report(item, "Alimentation vérifiée et rétablie.").next_status == PENDING_VALIDATION


def test_report_cannot_be_submitted_while_intervention_is_blocked():
    service = TechnicianInterventionService()
    item = intervention(IN_PROGRESS)
    service.record_diagnosis(item, "Accès fermé", "Aucune action possible sur site")
    service.block(item, "Accès au site indisponible")

    with pytest.raises(HTTPException) as error:
        service.submit_report(item, "Intervention terminée")

    assert error.value.status_code == 409
