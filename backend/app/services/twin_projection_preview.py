from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.thresholds import GLOBAL_DEFAULTS, get_thresholds
from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationDecision, ValidationResult
from app.models.models import HiveTwin, HiveTwinMetric
from app.services.twin_state_policy import TwinStatePolicy


METRIC_UNITS = {
    "temperature_c": "°C",
    "humidity_pct": "%",
    "sound_level": "%",
    "door_open": "boolean",
    "weight_kg": "kg",
    "gps_lat": "degrees",
    "gps_lng": "degrees",
    "battery_v": "V",
    "rssi": "dBm",
    "snr": "dB",
}


class TwinProjectionPreviewService:
    """Compute a Twin projection preview using reads and pure policy evaluation."""

    def __init__(
        self,
        session: AsyncSession,
        policy: TwinStatePolicy | None = None,
    ) -> None:
        self._session = session
        self._policy = policy or TwinStatePolicy()

    async def preview(
        self,
        command: MeasurementCommand,
        validation: ValidationResult,
        hive_id: int | None,
        baseline_metrics: dict[str, float] | None = None,
    ) -> dict[str, Any]:
        twin = await self._load_twin(hive_id)
        before_metrics = await self._load_metrics(twin)
        for name, value in (baseline_metrics or {}).items():
            before_metrics.setdefault(name, value)

        simulated_metrics = self._present_metrics(command)
        after_metrics = dict(before_metrics)
        projection_authorized = validation.decision == ValidationDecision.ACCEPTED

        if projection_authorized:
            after_metrics.update(simulated_metrics)
            policy_result = self._policy.evaluate(
                after_metrics,
                await get_thresholds(self._session, hive_id)
                if hive_id is not None
                else GLOBAL_DEFAULTS,
            )
            health_after = policy_result.health_status.value
            reason_codes = policy_result.reason_codes
            projection_status = "AUTHORIZED"
        else:
            health_after = twin.health_status if twin else "unknown"
            reason_codes = []
            projection_status = (
                "BLOCKED_CANDIDATE"
                if validation.decision == ValidationDecision.SUSPICIOUS
                else "BLOCKED_QUARANTINE"
            )

        metric_names = sorted(set(before_metrics) | set(simulated_metrics))
        comparisons = [{
            "metric": name,
            "unit": METRIC_UNITS.get(name, ""),
            "before": before_metrics.get(name),
            "simulated": simulated_metrics.get(name),
            "after": after_metrics.get(name),
            "changed": before_metrics.get(name) != after_metrics.get(name),
        } for name in metric_names]

        return {
            "projection_status": projection_status,
            "would_persist": False,
            "hive_id": hive_id,
            "twin_id": twin.id if twin else None,
            "revision_before": twin.revision if twin else None,
            "revision_after": (
                twin.revision + 1
                if twin and projection_authorized
                else twin.revision if twin else None
            ),
            "health_before": twin.health_status if twin else "unknown",
            "health_after": health_after,
            "reason_codes": reason_codes,
            "policy_version": self._policy.policy_version,
            "comparisons": comparisons,
        }

    async def _load_twin(self, hive_id: int | None) -> HiveTwin | None:
        if hive_id is None:
            return None
        return (
            await self._session.execute(
                select(HiveTwin).where(HiveTwin.hive_id == hive_id)
            )
        ).scalars().first()

    async def _load_metrics(self, twin: HiveTwin | None) -> dict[str, float]:
        if twin is None or twin.id is None:
            return {}
        rows = (
            await self._session.execute(
                select(HiveTwinMetric).where(HiveTwinMetric.twin_id == twin.id)
            )
        ).scalars().all()
        return {row.metric_name: row.current_value for row in rows}

    @staticmethod
    def _present_metrics(command: MeasurementCommand) -> dict[str, float]:
        values: dict[str, float] = {}
        for name in METRIC_UNITS:
            value = getattr(command, name)
            if value is not None:
                values[name] = float(value)
        return values
