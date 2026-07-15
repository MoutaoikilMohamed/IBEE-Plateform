from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.measurement_command import MeasurementCommand
from app.domain.twin_simulation import TwinSimulationRequest
from app.domain.validation import ValidationContext
from app.infrastructure.iot.history_repository import MeasurementHistoryRepository
from app.models.models import Device, Hive, HiveTwin, HiveTwinMetric
from app.services.twin_projection_preview import TwinProjectionPreviewService
from app.services.validation_engine import ValidationEngine


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TwinSimulationHiveNotFoundError(LookupError):
    pass


class TwinSimulationDeviceNotFoundError(LookupError):
    pass


class TwinScenarioSimulationService:
    """Evaluates a business scenario without invoking any write adapter."""

    def __init__(
        self,
        session: AsyncSession,
        validation_engine: ValidationEngine | None = None,
    ) -> None:
        self._session = session
        self._validation_engine = validation_engine or ValidationEngine()

    async def simulate(
        self,
        hive_id: int,
        request: TwinSimulationRequest,
    ) -> dict[str, Any]:
        hive = await self._session.get(Hive, hive_id)
        if hive is None or hive.deleted_at is not None:
            raise TwinSimulationHiveNotFoundError

        device = (await self._session.execute(
            select(Device)
            .where(Device.hive_id == hive_id)
            .order_by(Device.created_at)
            .limit(1)
        )).scalars().first()
        if device is None:
            raise TwinSimulationDeviceNotFoundError

        twin = (await self._session.execute(
            select(HiveTwin).where(HiveTwin.hive_id == hive_id)
        )).scalars().first()
        metric_rows = []
        if twin is not None:
            metric_rows = list((await self._session.execute(
                select(HiveTwinMetric).where(HiveTwinMetric.twin_id == twin.id)
            )).scalars().all())
        baseline_metrics = {
            metric.metric_name: metric.current_value for metric in metric_rows
        }

        history = await MeasurementHistoryRepository(
            self._session
        ).latest_reliable_for_device(device.id)
        baseline_observed_at = (
            twin.last_reliable_measurement_at
            if twin and twin.last_reliable_measurement_at
            else history.observed_at or _utcnow()
        )
        simulated_at = baseline_observed_at + timedelta(
            minutes=request.elapsed_minutes
        )
        correlation_id = f"TWIN-SIM-{uuid4().hex[:12]}"
        command = MeasurementCommand(
            device_eui=device.dev_eui,
            source="simulator",
            source_event_id=None,
            correlation_id=correlation_id,
            observed_at=simulated_at,
            received_at=simulated_at,
            **request.values.model_dump(exclude_none=True),
        )

        validation = self._validation_engine.evaluate(
            command,
            ValidationContext(
                hive_id=hive.id,
                device_id=device.id,
                evaluated_at=simulated_at,
                history=history,
            ),
        )
        preview = await TwinProjectionPreviewService(self._session).preview(
            command,
            validation,
            hive.id,
            baseline_metrics,
        )
        rule_families = self._group_rules(validation.model_dump(mode="json")["rule_results"])

        return {
            "mode": "read_only",
            "scenario": request.scenario,
            "hive": {
                "id": hive.id,
                "name": hive.name,
                "device_eui": device.dev_eui,
            },
            "baseline": {
                "twin_id": twin.id if twin else None,
                "revision": twin.revision if twin else None,
                "health_status": twin.health_status if twin else "unknown",
                "connectivity_status": twin.connectivity_status if twin else "unknown",
                "observed_at": baseline_observed_at,
                "metrics": baseline_metrics,
            },
            "simulation_clock": {
                "baseline_observed_at": baseline_observed_at,
                "elapsed_minutes": request.elapsed_minutes,
                "simulated_observed_at": simulated_at,
            },
            "command": command.model_dump(mode="json"),
            "history_evidence": history.model_dump(mode="json"),
            "validation": validation.model_dump(mode="json"),
            "rule_families": rule_families,
            "twin_preview": preview,
            "expected_effect": self._expected_effect(
                validation.decision.value,
                preview["projection_status"],
            ),
            "persistence": {
                "writes_performed": False,
                "objects_created": [],
                "events_published": False,
            },
        }

    @staticmethod
    def _group_rules(rules: list[dict[str, Any]]) -> list[dict[str, Any]]:
        grouped: dict[str, list[dict[str, Any]]] = {
            "quality": [],
            "physical": [],
            "temporal": [],
        }
        physical_codes = {
            "TEMPERATURE_PHYSICAL_RANGE",
            "HUMIDITY_PHYSICAL_RANGE",
            "SOUND_PHYSICAL_RANGE",
            "WEIGHT_PHYSICAL_RANGE",
            "BATTERY_PHYSICAL_RANGE",
            "GPS_LATITUDE_RANGE",
            "GPS_LONGITUDE_RANGE",
        }
        quality_codes = {
            "MEASUREMENT_VALUES_PRESENT",
            "MEASUREMENT_FRESHNESS",
            "MEASUREMENT_NOT_IN_FUTURE",
        }
        for rule in rules:
            family = (
                "physical" if rule["code"] in physical_codes
                else "quality" if rule["code"] in quality_codes
                else "temporal"
            )
            grouped[family].append(rule)

        return [{
            "family": family,
            "status": TwinScenarioSimulationService._family_status(items),
            "rules": items,
        } for family, items in grouped.items() if items]

    @staticmethod
    def _family_status(rules: list[dict[str, Any]]) -> str:
        failures = [rule for rule in rules if not rule["passed"]]
        if any(rule["severity"] == "error" for rule in failures):
            return "REJECTED"
        if failures:
            return "WARNING"
        return "CONFORM"

    @staticmethod
    def _expected_effect(decision: str, projection_status: str) -> str:
        if decision == "accepted" and projection_status == "AUTHORIZED":
            return "TWIN_WOULD_BE_UPDATED"
        if decision == "suspicious":
            return "CANDIDATE_WOULD_BE_CREATED"
        return "QUARANTINE_WOULD_BE_CREATED"
