from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.models.models import (
    Apiculteur,
    Device,
    Hive,
    HiveTwin,
    HiveTwinMetric,
    Measurement,
    TwinEvent,
)
from app.services.sensor_silence_monitor import SensorSilenceMonitor
from app.services.twin_recency_policy import TwinRecencyPolicy


NOW = datetime(2026, 7, 14, 12, 0, tzinfo=timezone.utc)


def test_monitor_persists_recency_transitions_once() -> None:
    asyncio.run(_monitor_scenario())


async def _monitor_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[
                    Apiculteur.__table__,
                    Hive.__table__,
                    Device.__table__,
                    Measurement.__table__,
                    HiveTwin.__table__,
                    HiveTwinMetric.__table__,
                    TwinEvent.__table__,
                ],
            )
        )

    async with factory() as session:
        owner = Apiculteur(company_name="Coopérative recency")
        session.add(owner)
        await session.flush()
        hive = Hive(name="Ruche silencieuse", apiculteur_id=owner.id)
        session.add(hive)
        await session.flush()
        device = Device(dev_eui="70b3d57ed0012345", hive_id=hive.id)
        session.add(device)
        await session.flush()
        measurement = Measurement(
            device_id=device.id,
            apiculteur_id=owner.id,
            ts=NOW - timedelta(hours=2),
            temperature_c=30.0,
        )
        session.add(measurement)
        await session.flush()
        twin = HiveTwin(
            hive_id=hive.id,
            connectivity_status="online",
            health_status="normal",
            reliability_status="fresh",
            last_reliable_measurement_at=measurement.ts,
            revision=3,
        )
        session.add(twin)
        await session.flush()
        session.add(HiveTwinMetric(
            twin_id=twin.id,
            metric_name="temperature_c",
            current_value=30.0,
            unit="°C",
            observed_at=measurement.ts,
            measurement_id=measurement.id,
            freshness_status="fresh",
        ))
        await session.commit()

        monitor = SensorSilenceMonitor(
            session,
            TwinRecencyPolicy(delayed_after_seconds=900, offline_after_seconds=3600),
        )
        first = await monitor.run_once(NOW)
        await session.commit()
        refreshed = (await session.execute(select(HiveTwin))).scalar_one()
        metric = (await session.execute(select(HiveTwinMetric))).scalar_one()
        events = (await session.execute(select(TwinEvent))).scalars().all()

        assert first.twins_changed == 1
        assert first.metrics_changed == 1
        assert refreshed.health_status == "normal"
        assert refreshed.connectivity_status == "offline"
        assert refreshed.reliability_status == "unreliable"
        assert refreshed.revision == 4
        assert metric.freshness_status == "expired"
        assert {event.event_type for event in events} == {
            "CONNECTIVITY_STATUS_CHANGED",
            "TWIN_RELIABILITY_CHANGED",
            "METRIC_FRESHNESS_CHANGED",
        }

        second = await monitor.run_once(NOW)
        await session.commit()
        assert second.twins_changed == 0
        assert second.metrics_changed == 0
        assert len((await session.execute(select(TwinEvent))).scalars().all()) == 3

    await engine.dispose()
