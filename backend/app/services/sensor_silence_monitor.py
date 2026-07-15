from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import HiveTwin, HiveTwinMetric, TwinEvent
from app.services.twin_recency_policy import TwinRecencyPolicy


@dataclass(frozen=True)
class SensorSilenceMonitorOutcome:
    twins_checked: int
    twins_changed: int
    metrics_changed: int


class SensorSilenceMonitor:
    """Persists recency transitions without changing the business health state."""

    def __init__(self, session: AsyncSession, policy: TwinRecencyPolicy) -> None:
        self._session = session
        self._policy = policy

    async def run_once(
        self,
        now: datetime | None = None,
    ) -> SensorSilenceMonitorOutcome:
        checked_at = now or datetime.now(timezone.utc)
        twins = (await self._session.execute(select(HiveTwin))).scalars().all()
        twin_ids = [twin.id for twin in twins if twin.id is not None]
        metrics = (
            await self._session.execute(
                select(HiveTwinMetric).where(HiveTwinMetric.twin_id.in_(twin_ids))
            )
        ).scalars().all() if twin_ids else []
        metrics_by_twin: dict[int, list[HiveTwinMetric]] = {}
        for metric in metrics:
            metrics_by_twin.setdefault(metric.twin_id, []).append(metric)

        twins_changed = 0
        metrics_changed = 0
        for twin in twins:
            result = self._policy.evaluate(twin.last_reliable_measurement_at, checked_at)
            changed = False
            changed |= self._change_twin_field(
                twin,
                "connectivity_status",
                result.connectivity_status.value,
                "CONNECTIVITY_STATUS_CHANGED",
                checked_at,
            )
            changed |= self._change_twin_field(
                twin,
                "reliability_status",
                result.reliability_status.value,
                "TWIN_RELIABILITY_CHANGED",
                checked_at,
            )
            twin.recency_policy_version = self._policy.policy_version
            twin.last_connectivity_check_at = checked_at

            for metric in metrics_by_twin.get(twin.id, []):
                freshness = self._policy.metric_freshness(metric.observed_at, checked_at)
                if metric.freshness_status == freshness:
                    continue
                previous = metric.freshness_status
                metric.freshness_status = freshness
                metric.updated_at = checked_at
                self._session.add(metric)
                self._session.add(TwinEvent(
                    twin_id=twin.id,
                    event_type="METRIC_FRESHNESS_CHANGED",
                    field_name=f"{metric.metric_name}.freshness_status",
                    previous_value=previous,
                    new_value=freshness,
                    policy_version=self._policy.policy_version,
                    occurred_at=checked_at,
                ))
                metrics_changed += 1
                changed = True

            if changed:
                twin.revision += 1
                twin.updated_at = checked_at
                twins_changed += 1
            self._session.add(twin)

        return SensorSilenceMonitorOutcome(
            twins_checked=len(twins),
            twins_changed=twins_changed,
            metrics_changed=metrics_changed,
        )

    def _change_twin_field(
        self,
        twin: HiveTwin,
        field_name: str,
        new_value: str,
        event_type: str,
        occurred_at: datetime,
    ) -> bool:
        previous_value = getattr(twin, field_name)
        if previous_value == new_value:
            return False
        setattr(twin, field_name, new_value)
        self._session.add(TwinEvent(
            twin_id=twin.id,
            event_type=event_type,
            field_name=field_name,
            previous_value=previous_value,
            new_value=new_value,
            policy_version=self._policy.policy_version,
            occurred_at=occurred_at,
        ))
        return True
