from __future__ import annotations

import asyncio

from app.api.routes_technician import MappingDryRunRequest, mapping_dry_run


def _run_chirpstack_mapping(payload: dict) -> dict:
    return asyncio.run(
        mapping_dry_run(
            source="chirpstack",
            request=MappingDryRunRequest(payload=payload),
            _={"role": "technician"},
        )
    )


def test_mapping_dry_run_returns_the_real_canonical_values_without_persistence() -> None:
    result = _run_chirpstack_mapping({
        "deviceInfo": {"devEui": "70B3D57ED0045678"},
        "time": "2026-07-13T10:42:19Z",
        "deduplicationId": "uplink-789",
        "rxInfo": [{"rssi": -87, "snr": 6.5}],
        "object": {
            "temperature": 34.2,
            "humidity": 62,
            "weightKg": 41.8,
        },
    })

    assert result["status"] == "mapped"
    assert result["strategy"] == "object décodé"
    assert result["command"]["device_eui"] == "70b3d57ed0045678"
    assert result["command"]["temperature_c"] == 34.2
    assert result["command"]["humidity_pct"] == 62.0
    assert result["command"]["weight_kg"] == 41.8
    assert result["command"]["rssi"] == -87.0
    assert result["persisted"] is False
    assert [step["status"] for step in result["steps"]] == ["PASS", "PASS"]


def test_mapping_dry_run_reports_a_contract_error_before_mapping() -> None:
    result = _run_chirpstack_mapping({
        "object": {"temperature": 34.2},
    })

    assert result["status"] == "failed"
    assert result["error"]["code"] == "INVALID_PAYLOAD_STRUCTURE"
    assert result["command"] is None
    assert result["produced_fields"] == []
    assert result["persisted"] is False
