from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.predict import STATE_META, predict as ai_predict
from app.domain.measurement_command import MeasurementCommand
from app.models.models import Measurement


class AcceptedMeasurementProjector:
    """Optional post-commit enrichment for an already reliable measurement.

    It is intentionally outside the validation transaction: an unavailable AI
    model must never invalidate a measurement that passed deterministic rules.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def enrich_for_live_stream(
        self,
        measurement_id: int,
        command: MeasurementCommand,
    ) -> dict[str, Any]:
        async with self._session.begin():
            measurement = await self._session.get(Measurement, measurement_id)
            if measurement is None:
                raise LookupError("ACCEPTED_MEASUREMENT_NOT_FOUND")

            ai = ai_predict(
                command.device_eui,
                command.model_dump(
                    exclude={
                        "device_eui", "source", "observed_at", "received_at",
                        "correlation_id", "source_event_id",
                    }
                ),
                command.observed_at,
            )
            measurement.hive_state = ai.label
            measurement.ai_confidence = ai.confidence
            self._session.add(measurement)
            await self._session.flush()

            return {
                "id": measurement.id,
                "ts": measurement.ts.isoformat(),
                "device_dev_eui": command.device_eui,
                "temperature_c": measurement.temperature_c,
                "humidity_pct": measurement.humidity_pct,
                "sound_level": measurement.sound_level,
                "door_open": measurement.door_open,
                "weight_kg": measurement.weight_kg,
                "gps_lat": measurement.gps_lat,
                "gps_lng": measurement.gps_lng,
                "battery_v": measurement.battery_v,
                "rssi": measurement.rssi,
                "snr": measurement.snr,
                "hive_state": measurement.hive_state,
                "ai_confidence": measurement.ai_confidence,
                "ai_color": STATE_META.get(ai.label, STATE_META["normal"])["color"],
            }
