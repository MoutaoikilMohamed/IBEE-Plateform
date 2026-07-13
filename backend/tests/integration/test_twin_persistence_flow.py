from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationDecision, ValidationResult
from app.models.models import (
    Apiculteur,
    Device,
    Hive,
    HiveTwin,
    HiveTwinMetric,
    HiveThreshold,
    Measurement,
    ObservationCandidate,
    ProcessedEvent,
    TwinEvent,
    ValidationTrace,
)
from app.services.persistence_coordinator import PersistenceCoordinator


NOW = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)


def test_accepted_measurement_creates_a_reliable_twin_projection() -> None:
    asyncio.run(_accepted_projection_scenario())


def test_suspicious_measurement_does_not_modify_the_twin() -> None:
    asyncio.run(_suspicious_measurement_scenario())


def test_partial_measurement_preserves_existing_twin_metrics() -> None:
    asyncio.run(_partial_measurement_scenario())


async def _accepted_projection_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        command = _command(temperature_c=42.0, humidity_pct=62.0, battery_v=4.0)

        outcome = await PersistenceCoordinator(session).persist_validation(
            command,
            _result(ValidationDecision.ACCEPTED),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        twin = (await session.execute(select(HiveTwin))).scalar_one()
        metrics = (await session.execute(select(HiveTwinMetric))).scalars().all()
        events = (await session.execute(select(TwinEvent))).scalars().all()
        measurements = (await session.execute(select(Measurement))).scalars().all()

        assert outcome.status == "accepted"
        assert len(measurements) == 1
        assert twin.health_status == "critical"
        assert twin.connectivity_status == "online"
        assert {metric.metric_name for metric in metrics} == {
            "temperature_c", "humidity_pct", "battery_v"
        }
        assert any(event.event_type == "HEALTH_STATUS_CHANGED" for event in events)
        assert any(event.event_type == "CONNECTIVITY_STATUS_CHANGED" for event in events)


async def _suspicious_measurement_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        outcome = await PersistenceCoordinator(session).persist_validation(
            _command(temperature_c=30.0),
            _result(ValidationDecision.SUSPICIOUS),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        assert outcome.status == "suspicious"
        assert (await session.execute(select(Measurement))).scalars().all() == []
        assert (await session.execute(select(HiveTwin))).scalars().all() == []
        assert len((await session.execute(select(ObservationCandidate))).scalars().all()) == 1


async def _partial_measurement_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        coordinator = PersistenceCoordinator(session)
        await coordinator.persist_validation(
            _command(temperature_c=30.0, humidity_pct=61.0),
            _result(ValidationDecision.ACCEPTED),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        await coordinator.persist_validation(
            _command(temperature_c=32.0),
            _result(ValidationDecision.ACCEPTED),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        metrics = (await session.execute(select(HiveTwinMetric))).scalars().all()
        by_name = {metric.metric_name: metric.current_value for metric in metrics}

        assert by_name["temperature_c"] == 32.0
        assert by_name["humidity_pct"] == 61.0


@asynccontextmanager
async def _database_session():
    engine = create_async_engine(
        "sqlite+aiosqlite://",
        poolclass=StaticPool,
    )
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
                    ProcessedEvent.__table__,
                    ValidationTrace.__table__,
                    HiveThreshold.__table__,
                    HiveTwin.__table__,
                    HiveTwinMetric.__table__,
                    TwinEvent.__table__,
                    ObservationCandidate.__table__,
                ],
            )
        )
    try:
        async with factory() as session:
            yield session
    finally:
        await engine.dispose()


async def _seed_hive(session: AsyncSession) -> tuple[Device, Hive]:
    apiculteur = Apiculteur(company_name="Cooperative test")
    session.add(apiculteur)
    await session.flush()
    hive = Hive(name="Ruche test", apiculteur_id=apiculteur.id)
    session.add(hive)
    await session.flush()
    device = Device(dev_eui="70b3d57ed0061234", hive_id=hive.id)
    session.add(device)
    await session.flush()
    return device, hive


def _command(**values: float) -> MeasurementCommand:
    return MeasurementCommand(
        device_eui="70b3d57ed0061234",
        source="simulator",
        source_event_id="twin-integration-1",
        correlation_id="twin-integration-1",
        observed_at=NOW - timedelta(minutes=1),
        received_at=NOW,
        **values,
    )


def _result(decision: ValidationDecision) -> ValidationResult:
    return ValidationResult(
        decision=decision,
        rule_results=[],
        score=1.0 if decision == ValidationDecision.ACCEPTED else 0.85,
    )
