from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.biological_state.command import BiologicalMeasurements, BiologicalObservationCommand
from app.biological_state.policy import (
    BiologicalDecisionPolicyService,
    policy_from_thresholds,
)
from app.core.thresholds import get_thresholds
from app.models.models import Device, Hive, Measurement


def _command_from_measurement(measurement: Measurement) -> BiologicalObservationCommand:
    """Represent an already persisted reading without creating a second event."""

    return BiologicalObservationCommand(
        device_eui=str(measurement.device_id),
        source="internal_simulator",
        source_event_id=f"measurement-{measurement.id}",
        correlation_id=f"biological-profile-reclassification-{measurement.id}",
        observed_at=measurement.ts,
        received_at=measurement.ts,
        measurements=BiologicalMeasurements(
            temperature_c=measurement.temperature_c,
            humidity_pct=measurement.humidity_pct,
            weight_kg=measurement.weight_kg,
            battery_v=measurement.battery_v,
            door_open=measurement.door_open,
            sound_level=measurement.sound_level,
        ),
    )


async def reclassify_latest_biological_measurements(
    session: AsyncSession,
    hive_ids: Iterable[int],
) -> list[dict[str, object]]:
    """Evaluate each affected hive's latest biological reading with active thresholds.

    The result is deliberately a derived projection: the source measurement remains
    immutable and the operational TOR Twin is not involved in this laboratory flow.
    """

    results: list[dict[str, object]] = []
    policy_service = BiologicalDecisionPolicyService()

    for hive_id in dict.fromkeys(hive_ids):
        hive = await session.get(Hive, hive_id)
        if hive is None:
            continue

        measurement = (await session.execute(
            select(Measurement)
            .join(Device, Device.id == Measurement.device_id)
            .where(Device.hive_id == hive_id)
            .order_by(Measurement.ts.desc(), Measurement.id.desc())
            .limit(1)
        )).scalars().first()
        if measurement is None:
            results.append({"hive_id": hive_id, "status": "no_measurement"})
            continue

        thresholds = await get_thresholds(session, hive_id)
        version = (
            f"biological-profile-{hive.threshold_profile_id}"
            if hive.threshold_profile_id is not None
            else "biological-default-v1"
        )
        outcome = policy_service.evaluate(
            _command_from_measurement(measurement),
            policy_from_thresholds(thresholds, version=version),
        )
        results.append({
            "hive_id": hive_id,
            "measurement_id": measurement.id,
            "observed_at": measurement.ts.isoformat(),
            "status": "reclassified",
            "global_severity": outcome.global_severity.name,
            "policy_version": outcome.policy_version,
            "reason_codes": list(outcome.primary_reasons),
        })

    return results
