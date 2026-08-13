from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app.models.models import OperationalAnomaly, OperationalIncident
from app.services.incident_coordination_service import IncidentCoordinationService


def anomaly(status="DETECTED"):
    return OperationalAnomaly(code="ANOM-2026-1", hive_id=1, reason_code="POWER", status=status)


def incident(**values):
    return OperationalIncident(reference="INC-2026-1", hive_id=1, supervisor_id=1, title="Contrôle", **values)


def test_false_positive_requires_reason():
    with pytest.raises(HTTPException) as error:
        IncidentCoordinationService().mark_false_positive(anomaly(), " ")
    assert error.value.status_code == 422


def test_close_requires_current_version():
    value = incident()
    service = IncidentCoordinationService()
    service.close_incident(value, expected_version=value.version)
    assert value.status == "CLOSED"
    assert value.closed_at is not None
    assert value.cause_treated is True
    assert value.operational_return == "SUPERVISOR_CONFIRMED"


def test_close_rejects_a_stale_version():
    value = incident()
    with pytest.raises(HTTPException) as error:
        IncidentCoordinationService().close_incident(value, expected_version=value.version + 1)
    assert error.value.status_code == 409
