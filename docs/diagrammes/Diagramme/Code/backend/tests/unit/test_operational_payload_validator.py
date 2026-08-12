from __future__ import annotations

import pytest

from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.operational_payload_validator import OperationalPayloadValidator


def _payload() -> dict:
    return {
        "payload_version": "1.0.0",
        "boot_id": "BOOT-0042",
        "sample_sequence": 731,
        "firmware_version": "1.0.3",
        "observed_at": "2026-07-20T11:40:14Z",
        "sensors": [
            {"signal_type": "HIVE_AT_REFERENCE", "value": True, "acquisition_status": "OK", "diagnostic_code": None},
            {"signal_type": "LID_CLOSED", "value": True, "acquisition_status": "OK", "diagnostic_code": None},
            {"signal_type": "MAIN_POWER_PRESENT", "value": True, "acquisition_status": "OK", "diagnostic_code": None},
            {"signal_type": "BACKUP_POWER_AVAILABLE", "value": True, "acquisition_status": "OK", "diagnostic_code": None},
            {"signal_type": "INSIDE_GEOFENCE", "value": True, "acquisition_status": "OK", "diagnostic_code": None},
        ],
    }


def test_accepts_the_complete_five_signal_snapshot() -> None:
    OperationalPayloadValidator().validate(_payload())


def test_rejects_a_snapshot_missing_one_required_signal() -> None:
    payload = _payload()
    payload["sensors"].pop()

    with pytest.raises(AdapterMappingError) as error:
        OperationalPayloadValidator().validate(payload)

    assert error.value.code == "INVALID_OPERATIONAL_PAYLOAD"
