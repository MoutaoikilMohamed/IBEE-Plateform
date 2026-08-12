from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app.models.models import LocalVerificationRequest, OperationalAnomaly, OperationalIncident
from app.services.incident_coordination_service import IncidentCoordinationService


def anomaly(status="DETECTED"):
    return OperationalAnomaly(code="ANOM-2026-1", hive_id=1, reason_code="POWER", status=status)


def verification(status="REQUESTED"):
    return LocalVerificationRequest(
        reference="VER-2026-1", incident_id=1, hive_id=1, requested_by_id=1,
        assigned_farmer_id=2, reason="Vérifier le couvercle", status=status,
    )


def incident(**values):
    return OperationalIncident(reference="INC-2026-1", hive_id=1, supervisor_id=1, title="Contrôle", **values)


def test_false_positive_requires_reason():
    with pytest.raises(HTTPException) as error:
        IncidentCoordinationService().mark_false_positive(anomaly(), " ")
    assert error.value.status_code == 422


def test_declaration_requires_acknowledgement():
    with pytest.raises(HTTPException) as error:
        IncidentCoordinationService().declare_local_verification(verification())
    assert error.value.status_code == 409


def test_verification_state_machine_tracks_human_proof_without_twin():
    request = verification()
    service = IncidentCoordinationService()
    service.acknowledge_local_verification(request)
    service.declare_local_verification(request)
    change = service.review_local_verification(request, confirmed=True)
    assert request.status == "VERIFIED"
    assert request.operational_return == "CONFIRMED"
    assert change.event_type == "OPERATIONAL_RETURN_CONFIRMED"


def test_incident_cannot_close_when_active_intervention_exists():
    value = incident(cause_treated=True, operational_return="CONFIRMED")
    with pytest.raises(HTTPException) as error:
        IncidentCoordinationService().close_incident(value, active_interventions=1, expected_version=value.version)
    assert error.value.status_code == 409
    assert "intervention" in error.value.detail["blockers"][0].lower()


def test_close_requires_current_version_and_confirmed_return():
    value = incident(cause_treated=True, operational_return="CONFIRMED")
    service = IncidentCoordinationService()
    service.close_incident(value, active_interventions=0, expected_version=value.version)
    assert value.status == "CLOSED"
    assert value.closed_at is not None
