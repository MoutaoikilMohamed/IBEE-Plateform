from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.thresholds import get_thresholds
from app.domain.measurement_command import MeasurementCommand
from app.models.models import HiveTwin, HiveTwinMetric, Measurement, TwinEvent
from app.services.twin_state_policy import TwinStatePolicy


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TwinProjectionService:
    """Projects an accepted measurement into the current hive Twin state.

    The caller owns the transaction. Suspicious and rejected observations never
    call this service, so every stored Twin metric is reliable by construction.
    """

    def __init__(self, session: AsyncSession, policy: TwinStatePolicy | None = None) -> None:
        self._session = session
        self._policy = policy or TwinStatePolicy()

    async def project_accepted(
        self,
        command: MeasurementCommand,
        measurement: Measurement,
        hive_id: int,
    ) -> HiveTwin:
        twin = await self._get_or_create_twin(hive_id)
        metric_values = self._present_metrics(command)
        await self._upsert_metrics(twin, metric_values, command, measurement)

        all_metrics = await self._current_metrics(twin.id)
        policy_result = self._policy.evaluate(
            all_metrics,
            await get_thresholds(self._session, hive_id),
        )

        now = _utcnow()
        await self._record_change(
            twin, "health_status", twin.health_status, policy_result.health_status.value,
            "HEALTH_STATUS_CHANGED", measurement, command,
        )
        await self._record_change(
            twin, "connectivity_status", twin.connectivity_status,
            policy_result.connectivity_status.value, "CONNECTIVITY_STATUS_CHANGED",
            measurement, command,
        )
        twin.health_status = policy_result.health_status.value
        twin.connectivity_status = policy_result.connectivity_status.value
        twin.policy_version = policy_result.policy_version
        twin.last_reliable_measurement_at = command.observed_at
        twin.last_connectivity_check_at = now
        twin.revision += 1
        twin.updated_at = now
        self._session.add(twin)
        return twin

    async def _get_or_create_twin(self, hive_id: int) -> HiveTwin:
        twin = (
            await self._session.execute(select(HiveTwin).where(HiveTwin.hive_id == hive_id))
        ).scalars().first()
        if twin is not None:
            return twin

        twin = HiveTwin(hive_id=hive_id)
        self._session.add(twin)
        await self._session.flush()
        self._session.add(
            TwinEvent(
                twin_id=twin.id,
                event_type="TWIN_CREATED",
                new_value="created",
                policy_version=twin.policy_version,
            )
        )
        return twin

    async def _upsert_metrics(
        self,
        twin: HiveTwin,
        values: dict[str, tuple[float, str]],
        command: MeasurementCommand,
        measurement: Measurement,
    ) -> None:
        for metric_name, (value, unit) in values.items():
            metric = (
                await self._session.execute(
                    select(HiveTwinMetric).where(
                        HiveTwinMetric.twin_id == twin.id,
                        HiveTwinMetric.metric_name == metric_name,
                    )
                )
            ).scalars().first()
            previous_value = metric.current_value if metric else None
            if metric is None:
                metric = HiveTwinMetric(
                    twin_id=twin.id,
                    metric_name=metric_name,
                    current_value=value,
                    unit=unit,
                    observed_at=command.observed_at,
                    measurement_id=measurement.id,
                )
            else:
                metric.current_value = value
                metric.unit = unit
                metric.observed_at = command.observed_at
                metric.measurement_id = measurement.id
                metric.freshness_status = "fresh"
                metric.updated_at = _utcnow()
            self._session.add(metric)
            if previous_value != value:
                self._session.add(
                    TwinEvent(
                        twin_id=twin.id,
                        event_type="METRIC_UPDATED",
                        field_name=metric_name,
                        previous_value=str(previous_value) if previous_value is not None else None,
                        new_value=str(value),
                        measurement_id=measurement.id,
                        source_event_id=command.source_event_id,
                        policy_version=twin.policy_version,
                    )
                )
        await self._session.flush()

    async def _current_metrics(self, twin_id: int) -> dict[str, float]:
        rows = (
            await self._session.execute(
                select(HiveTwinMetric).where(HiveTwinMetric.twin_id == twin_id)
            )
        ).scalars().all()
        return {row.metric_name: row.current_value for row in rows}

    async def _record_change(
        self,
        twin: HiveTwin,
        field_name: str,
        previous_value: str,
        new_value: str,
        event_type: str,
        measurement: Measurement,
        command: MeasurementCommand,
    ) -> None:
        if previous_value == new_value:
            return
        self._session.add(
            TwinEvent(
                twin_id=twin.id,
                event_type=event_type,
                field_name=field_name,
                previous_value=previous_value,
                new_value=new_value,
                measurement_id=measurement.id,
                source_event_id=command.source_event_id,
                policy_version=self._policy.policy_version,
            )
        )

    @staticmethod
    def _present_metrics(command: MeasurementCommand) -> dict[str, tuple[float, str]]:
        values: dict[str, tuple[float, str]] = {}
        candidates = {
            "temperature_c": (command.temperature_c, "°C"),
            "humidity_pct": (command.humidity_pct, "%"),
            "sound_level": (command.sound_level, "%"),
            "door_open": (float(command.door_open) if command.door_open is not None else None, "boolean"),
            "weight_kg": (command.weight_kg, "kg"),
            "gps_lat": (command.gps_lat, "degrees"),
            "gps_lng": (command.gps_lng, "degrees"),
            "battery_v": (command.battery_v, "V"),
            "rssi": (command.rssi, "dBm"),
            "snr": (command.snr, "dB"),
        }
        for name, (value, unit) in candidates.items():
            if value is not None:
                values[name] = (float(value), unit)
        return values
