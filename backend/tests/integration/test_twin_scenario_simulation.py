from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.domain.twin_simulation import TwinSimulationRequest
from app.models.models import (
    Apiculteur,
    Device,
    Hive,
    HiveThreshold,
    HiveTwin,
    HiveTwinMetric,
    Measurement,
    TwinEvent,
)
from app.services.twin_scenario_simulation_service import (
    TwinScenarioSimulationService,
)


NOW = datetime(2026, 7, 14, 10, 0, tzinfo=timezone.utc)


def test_twin_scenario_uses_real_rules_without_persisting() -> None:
    asyncio.run(_simulation_scenario())


async def _simulation_scenario() -> None:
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
                    HiveThreshold.__table__,
                    HiveTwin.__table__,
                    HiveTwinMetric.__table__,
                    TwinEvent.__table__,
                ],
            )
        )

    async with factory() as session:
        apiculteur = Apiculteur(company_name="Coopérative simulation")
        session.add(apiculteur)
        await session.flush()
        hive = Hive(name="Ruche simulation", apiculteur_id=apiculteur.id)
        session.add(hive)
        await session.flush()
        device = Device(dev_eui="70b3d57ed0099999", hive_id=hive.id)
        session.add(device)
        await session.flush()
        measurement = Measurement(
            device_id=device.id,
            apiculteur_id=apiculteur.id,
            ts=NOW,
            temperature_c=30.0,
            humidity_pct=60.0,
            weight_kg=100.0,
        )
        session.add(measurement)
        await session.flush()
        twin = HiveTwin(
            hive_id=hive.id,
            health_status="normal",
            connectivity_status="online",
            revision=4,
            last_reliable_measurement_at=NOW,
        )
        session.add(twin)
        await session.flush()
        session.add_all([
            HiveTwinMetric(
                twin_id=twin.id,
                metric_name=name,
                current_value=value,
                unit=unit,
                observed_at=NOW,
                measurement_id=measurement.id,
            )
            for name, value, unit in (
                ("temperature_c", 30.0, "°C"),
                ("humidity_pct", 60.0, "%"),
                ("weight_kg", 100.0, "kg"),
            )
        ])
        await session.commit()

        counts_before = await _row_counts(session)
        service = TwinScenarioSimulationService(session)
        suspicious = await service.simulate(
            hive.id,
            TwinSimulationRequest(
                scenario="weight_drop",
                elapsed_minutes=2,
                values={"weight_kg": 40.0},
            ),
        )

        assert suspicious["validation"]["decision"] == "suspicious"
        assert suspicious["twin_preview"]["projection_status"] == "BLOCKED_CANDIDATE"
        assert suspicious["twin_preview"]["comparisons"][2]["after"] == 100.0
        assert suspicious["expected_effect"] == "CANDIDATE_WOULD_BE_CREATED"
        assert suspicious["persistence"]["writes_performed"] is False

        accepted = await service.simulate(
            hive.id,
            TwinSimulationRequest(
                scenario="normal",
                elapsed_minutes=5,
                values={"temperature_c": 31.0},
            ),
        )

        temperature = next(
            item for item in accepted["twin_preview"]["comparisons"]
            if item["metric"] == "temperature_c"
        )
        assert accepted["validation"]["decision"] == "accepted"
        assert accepted["twin_preview"]["projection_status"] == "AUTHORIZED"
        assert temperature == {
            "metric": "temperature_c",
            "unit": "°C",
            "before": 30.0,
            "simulated": 31.0,
            "after": 31.0,
            "changed": True,
        }
        assert await _row_counts(session) == counts_before

    await engine.dispose()


async def _row_counts(session) -> tuple[int, int, int, int]:
    return tuple([
        (await session.execute(select(func.count(model.id)))).scalar_one()
        for model in (Measurement, HiveTwin, HiveTwinMetric, TwinEvent)
    ])
