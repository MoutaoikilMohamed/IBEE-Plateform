from __future__ import annotations

"""Isolated simulation API for the Supervisor laboratory.

No production observation, Twin projection, incident, or trace is persisted by
this router. Operational TOR and biological measurements are evaluated through
two explicitly separated contracts and policies.
"""

from datetime import timedelta
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.api.technician_access import require_supervisor_access
from app.biological_state.command import BiologicalMeasurements, BiologicalObservationCommand
from app.biological_state.payload_validator import BiologicalPayloadValidator
from app.biological_state.policy import BiologicalDecisionPolicyService
from app.domain.operational_decision import OperationalDecisionPolicy
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.simulator_operational import SimulatorOperationalAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.operational_payload_validator import OperationalPayloadValidator
from app.services.operational_decision_policy import OperationalDecisionPolicyService
from app.services.operational_signal_admissibility_service import OperationalSignalAdmissibilityService


router = APIRouter(dependencies=[Depends(require_supervisor_access)])

REQUIRED_OPERATIONAL_SIGNALS = {
    "HIVE_AT_REFERENCE",
    "LID_CLOSED",
    "MAIN_POWER_PRESENT",
    "BACKUP_POWER_AVAILABLE",
    "INSIDE_GEOFENCE",
}


class SimulationTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hiveId: str = Field(min_length=1)
    deviceId: str = Field(min_length=1)


class SimulationEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    eventType: str = Field(min_length=1)
    observedAt: str = Field(min_length=1)
    sequenceId: int = Field(ge=0)
    correlationId: str = Field(min_length=1)


class SimulationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["SIMULATOR"]
    transport: Literal["HTTP"]
    simulationType: Literal["OPERATIONAL", "BIOLOGICAL"]
    mode: Literal["MANUAL", "PREDEFINED_SCENARIO"]
    target: SimulationTarget
    scenarioId: str | None = None
    event: SimulationEvent
    measurements: dict[str, Any] = Field(default_factory=dict)
    states: dict[str, bool | None] = Field(default_factory=dict)
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_operational_signal_set(self) -> "SimulationRequest":
        if self.simulationType == "OPERATIONAL":
            missing = sorted(REQUIRED_OPERATIONAL_SIGNALS.difference(self.states))
            if missing:
                raise ValueError(f"signaux opérationnels manquants: {', '.join(missing)}")
        if self.simulationType == "BIOLOGICAL":
            required = {"temperatureCelsius", "relativeHumidity", "batteryVoltage", "doorOpen"}
            missing = sorted(required.difference(self.measurements))
            if missing:
                raise ValueError(f"mesures biologiques manquantes: {', '.join(missing)}")
        return self


def _sensor(signal_type: str, value: bool | None, status_value: str = "OK") -> dict[str, Any]:
    acquisition_status = status_value if status_value in {"OK", "DISCONNECTED", "FAULT", "DEFAULTED", "UNKNOWN"} else "UNKNOWN"
    return {
        "signal_type": signal_type,
        "value": value if acquisition_status == "OK" else None,
        "acquisition_status": acquisition_status,
        "diagnostic_code": None if acquisition_status == "OK" else "SIMULATED_ACQUISITION_STATUS",
    }


def _payload_from_request(request: SimulationRequest) -> dict[str, Any]:
    states = request.states
    lid_status = "OK" if states.get("doorSensorOnline", True) else "DISCONNECTED"
    return {
        "deduplicationId": request.event.correlationId,
        "deviceInfo": {"devEui": request.target.deviceId},
        "object": {
            "payload_version": "1.0.0",
            "boot_id": str(request.metadata.get("bootId", "SIMULATION-BOOT")),
            "sample_sequence": request.event.sequenceId,
            "firmware_version": str(request.metadata.get("firmwareVersion", "simulation-1.0")),
            "observed_at": request.event.observedAt,
            "sensors": [
                _sensor("HIVE_AT_REFERENCE", states["HIVE_AT_REFERENCE"]),
                _sensor("LID_CLOSED", states["LID_CLOSED"], lid_status),
                _sensor("MAIN_POWER_PRESENT", states["MAIN_POWER_PRESENT"]),
                _sensor("BACKUP_POWER_AVAILABLE", states["BACKUP_POWER_AVAILABLE"]),
                _sensor("INSIDE_GEOFENCE", states["INSIDE_GEOFENCE"]),
            ],
        },
    }


def _biological_payload_from_request(request: SimulationRequest) -> dict[str, Any]:
    measurements = request.measurements
    return {
        "payload_version": "1.0.0",
        "temperature_c": measurements.get("temperatureCelsius"),
        "humidity_pct": measurements.get("relativeHumidity"),
        "weight_kg": measurements.get("weightKg"),
        "battery_v": measurements.get("batteryVoltage"),
        "door_open": measurements.get("doorOpen"),
        "sound_level": measurements.get("soundLevelDb"),
    }


@router.post("/simulations", status_code=status.HTTP_202_ACCEPTED)
async def submit_simulation(request: SimulationRequest) -> JSONResponse:
    """Evaluate an isolated scenario without projecting the production Twin."""
    simulation_id = str(uuid4())
    if request.simulationType == "BIOLOGICAL":
        raw_payload = _biological_payload_from_request(request)
        try:
            BiologicalPayloadValidator().validate(raw_payload)
            command = BiologicalObservationCommand(
                device_eui=request.target.deviceId.lower(),
                source="internal_simulator",
                source_event_id=request.event.correlationId,
                observed_at=request.event.observedAt,
                received_at=request.event.observedAt,
                measurements=BiologicalMeasurements(
                    temperature_c=raw_payload["temperature_c"],
                    humidity_pct=raw_payload["humidity_pct"],
                    weight_kg=raw_payload["weight_kg"],
                    battery_v=raw_payload["battery_v"],
                    door_open=raw_payload["door_open"],
                    sound_level=raw_payload["sound_level"],
                ),
                correlation_id=request.event.correlationId,
            )
            outcome = BiologicalDecisionPolicyService().evaluate(command)
        except (AdapterMappingError, ValueError) as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
        return JSONResponse(
            status_code=status.HTTP_202_ACCEPTED,
            content={
                "simulationId": simulation_id,
                "correlationId": request.event.correlationId,
                "status": "ACCEPTED",
                "submittedAt": request.event.observedAt,
                "decision": {
                    "globalSeverity": outcome.global_severity.name,
                    "primaryReasons": list(outcome.primary_reasons),
                    "policyVersion": outcome.policy_version,
                    "localDecisions": [
                        {"table": decision.table, "state": decision.state, "severity": decision.severity.name}
                        for decision in (
                            outcome.temperature,
                            outcome.humidity,
                            outcome.battery,
                            outcome.door,
                            outcome.weight,
                        )
                    ],
                },
            },
        )

    raw_payload = _payload_from_request(request)
    envelope = RawIoTEnvelope(
        source="internal_simulator",
        transport="internal_call",
        source_event_id=request.event.correlationId,
        correlation_id=request.event.correlationId,
        payload=raw_payload,
        event_type=request.event.eventType,
        schema_id="ibee-operational-sensor-payload",
        declared_schema_version="1.0.0",
        metadata={"rssi": request.measurements.get("rssi"), "snr": request.measurements.get("snr")},
    )
    try:
        OperationalPayloadValidator().validate(raw_payload["object"])
        command = SimulatorOperationalAdapter().to_operational_observation(envelope)
        admissibility = OperationalSignalAdmissibilityService().evaluate(command)
        outcome = OperationalDecisionPolicyService().evaluate(
            admissibility,
            OperationalDecisionPolicy(),
            lid_open_duration=timedelta(minutes=float(request.metadata.get("lidOpenDurationMinutes", 0))),
        )
    except (AdapterMappingError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    return JSONResponse(
        status_code=status.HTTP_202_ACCEPTED,
        content={
            "simulationId": simulation_id,
            "correlationId": request.event.correlationId,
            "status": "ACCEPTED",
            "submittedAt": request.event.observedAt,
            "decision": {
                "globalSeverity": outcome.global_severity.name,
                "primaryReasons": list(outcome.primary_reasons),
                "policyVersion": outcome.policy_version,
            },
        },
    )
