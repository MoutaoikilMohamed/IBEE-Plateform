from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.domain.operational_decision import OperationalDecisionPolicy
from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    OperationalSignal,
    RadioContext,
)
from app.models.models import (
    Device,
    Hive,
    OperationalProfile,
    OperationalDecisionTrace,
    OperationalTwin,
    OperationalTwinEvent,
    OperationalTwinSignal,
)
from app.services.operational_decision_policy import OperationalDecisionPolicyService
from app.services.operational_signal_admissibility_service import OperationalSignalAdmissibilityService
from app.services.operational_twin_projection_service import OperationalTwinProjectionService


BASE_TIME = datetime(2026, 7, 23, 10, 0, tzinfo=timezone.utc)


def _command(**overrides: object) -> OperationalObservationCommand:
    values: dict[str, object] = {
        "device_eui": "70b3d57ed0061234",
        "source": "chirpstack",
        "source_event_id": "uplink-1",
        "observed_at": BASE_TIME,
        "broker_enqueued_at": BASE_TIME + timedelta(seconds=2),
        "received_at": BASE_TIME + timedelta(seconds=4),
        "sequence_number": 1,
        "boot_id": "BOOT-1",
        "firmware_version": "1.0.0",
        "signals": [
            OperationalSignal(signal_type="HIVE_AT_REFERENCE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="LID_CLOSED", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="MAIN_POWER_PRESENT", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="BACKUP_POWER_AVAILABLE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="INSIDE_GEOFENCE", value=True, acquisition_status="OK"),
        ],
        "radio_context": RadioContext(),
        "correlation_id": "correlation-1",
    }
    values.update(overrides)
    return OperationalObservationCommand(**values)


async def _project(session, command: OperationalObservationCommand):
    admissibility = OperationalSignalAdmissibilityService().evaluate(command)
    decision = OperationalDecisionPolicyService().evaluate(
        admissibility,
        OperationalDecisionPolicy(),
    )
    return await OperationalTwinProjectionService(session).project(
        command,
        hive_id=1,
        device_id=1,
        operational_profile_id=1,
        admissibility=admissibility,
        decision=decision,
    )


def test_initial_projection_creates_a_twin_and_five_current_signals() -> None:
    asyncio.run(_initial_projection_scenario())


async def _initial_projection_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[
                    Hive.__table__,
                    Device.__table__,
                    OperationalProfile.__table__,
                    OperationalTwin.__table__,
                    OperationalTwinSignal.__table__,
                    OperationalTwinEvent.__table__,
                    OperationalDecisionTrace.__table__,
                ],
            )
        )
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as session:
        session.add(Hive(id=1, name="Ruche operationnelle", apiculteur_id=1))
        session.add(Device(id=1, dev_eui="70b3d57ed0061234", hive_id=1))
        session.add(OperationalProfile(id=1, name="default", version="1.0.0"))
        await session.commit()

        async with session.begin():
            outcome = await _project(session, _command())

        twin = await session.get(OperationalTwin, outcome.twin_id)
        signals = (await session.execute(select(OperationalTwinSignal))).scalars().all()
        events = (await session.execute(select(OperationalTwinEvent))).scalars().all()
        decisions = (await session.execute(select(OperationalDecisionTrace))).scalars().all()

        assert outcome.status == "initialized"
        assert twin is not None
        assert twin.global_severity == "NORMAL"
        assert len(signals) == 5
        assert any(event.event_type == "TWIN_INITIALIZED" for event in events)
        assert len(decisions) == 1
        assert decisions[0].global_severity == "NORMAL"

    await engine.dispose()


def test_stale_projection_cannot_roll_the_twin_back() -> None:
    asyncio.run(_stale_projection_scenario())


async def _stale_projection_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[
                    Hive.__table__,
                    Device.__table__,
                    OperationalProfile.__table__,
                    OperationalTwin.__table__,
                    OperationalTwinSignal.__table__,
                    OperationalTwinEvent.__table__,
                    OperationalDecisionTrace.__table__,
                ],
            )
        )
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as session:
        session.add(Hive(id=1, name="Ruche operationnelle", apiculteur_id=1))
        session.add(Device(id=1, dev_eui="70b3d57ed0061234", hive_id=1))
        session.add(OperationalProfile(id=1, name="default", version="1.0.0"))
        await session.commit()

        async with session.begin():
            await _project(session, _command(sequence_number=2, source_event_id="uplink-2"))
        async with session.begin():
            outcome = await _project(session, _command(sequence_number=1, source_event_id="uplink-1"))

        twin = (await session.execute(select(OperationalTwin))).scalars().one()
        assert outcome.status == "skipped_stale"
        assert twin.last_sequence_number == 2

    await engine.dispose()
