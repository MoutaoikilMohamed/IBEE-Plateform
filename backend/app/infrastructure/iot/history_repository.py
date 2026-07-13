from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.validation import HistorySnapshot
from app.models.models import Measurement


class MeasurementHistoryRepository:
    """Reads only reliable observations: candidates and quarantines are excluded."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def latest_reliable_for_device(self, device_id: int) -> HistorySnapshot:
        measurement = (
            await self._session.execute(
                select(Measurement)
                .where(Measurement.device_id == device_id)
                .order_by(Measurement.ts.desc())
                .limit(1)
            )
        ).scalars().first()
        if measurement is None:
            return HistorySnapshot()

        return HistorySnapshot(
            observed_at=measurement.ts,
            temperature_c=measurement.temperature_c,
            humidity_pct=measurement.humidity_pct,
            weight_kg=measurement.weight_kg,
        )

