from __future__ import annotations

import asyncio

import pytest

from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.apicurio_contract_validator import ApicurioContractValidator


SCHEMA_V1 = {
    "type": "object",
    "additionalProperties": False,
    "required": ["temperature_c", "humidity_pct", "door_open", "battery_v"],
    "properties": {
        "temperature_c": {"type": ["number", "null"]},
        "humidity_pct": {"type": ["number", "null"]},
        "door_open": {"type": "boolean"},
        "battery_v": {"type": ["number", "null"]},
    },
}


def test_accepts_decoded_payload_matching_the_provisioned_contract() -> None:
    asyncio.run(_acceptance_scenario())


def test_reports_missing_and_unexpected_contract_fields() -> None:
    asyncio.run(_violation_scenario())


async def _load_schema(group_id: str, artifact_id: str, version: str) -> dict:
    assert group_id == "ibee-iot"
    assert artifact_id == "ibee-sensor-payload"
    assert version == "1.0.0"
    return SCHEMA_V1


async def _acceptance_scenario() -> None:
    validator = ApicurioContractValidator(enabled=True, schema_loader=_load_schema)

    await validator.validate(
        {
            "temperature_c": 34.2,
            "humidity_pct": 62.0,
            "door_open": False,
            "battery_v": 3.9,
        },
        "1.0.0",
    )


async def _violation_scenario() -> None:
    validator = ApicurioContractValidator(enabled=True, schema_loader=_load_schema)

    with pytest.raises(AdapterMappingError) as error:
        await validator.validate(
            {
                "temperature_c": "34.2",
                "humidity_pct": 62.0,
                "door_open": False,
                "unexpected": True,
            },
            "1.0.0",
        )

    assert error.value.code == "CONTRACT_VIOLATION"
    violations = error.value.details["violations"]
    assert any(item["field"] == "temperature_c" for item in violations)
    assert any(item["field"] == "$" for item in violations)
