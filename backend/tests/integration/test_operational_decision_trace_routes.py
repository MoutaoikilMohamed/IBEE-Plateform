from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.api.routes_operational_supervision import (
    operational_decision_detail,
    operational_decision_trace,
    operational_decisions,
)
from app.models.models import (
    Device,
    Hive,
    OperationalDecisionTrace,
    OperationalProfile,
    OperationalTwin,
    OperationalTwinEvent,
    ProcessedOperationalEvent,
)


BASE_TIME = datetime(2026, 8, 12, 14, 47, tzinfo=timezone.utc)


def test_decision_consultation_returns_only_persisted_evidence() -> None:
    asyncio.run(_decision_consultation_scenario())


async def _decision_consultation_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    tables = [
        Hive.__table__,
        Device.__table__,
        OperationalProfile.__table__,
        OperationalTwin.__table__,
        OperationalDecisionTrace.__table__,
        OperationalTwinEvent.__table__,
        ProcessedOperationalEvent.__table__,
    ]
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=tables,
            )
        )
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as session:
        session.add(Hive(id=1, name="Ruche-4A12", apiculteur_id=1))
        session.add(Device(id=1, dev_eui="70b3d57ed0064a12", hive_id=1))
        session.add(OperationalProfile(id=1, name="standard", version="operational-policy-v1"))
        session.add(
            OperationalTwin(
                id=1,
                hive_id=1,
                device_id=1,
                operational_profile_id=1,
                global_severity="CRITICAL",
                policy_version="operational-policy-v1",
            )
        )
        session.add(
            OperationalDecisionTrace(
                id=7,
                twin_id=1,
                hive_id=1,
                device_id=1,
                source_event_id="uplink-4a12",
                boot_id="BOOT-7",
                sequence_number=42,
                global_severity="CRITICAL",
                energy_state="POWER_UNAVAILABLE",
                energy_severity="CRITICAL",
                position_state="POSITION_OK",
                position_severity="NORMAL",
                lid_state="LID_CLOSED",
                lid_severity="NORMAL",
                primary_reasons=["MAIN_POWER_UNAVAILABLE"],
                policy_version="operational-policy-v1",
                observed_at=BASE_TIME,
                evaluated_at=BASE_TIME + timedelta(seconds=1),
            )
        )
        session.add(
            ProcessedOperationalEvent(
                source_identity="chirpstack:uplink-4a12",
                observation_identity="70b3d57ed0064a12:BOOT-7:42",
                payload_hash="a" * 64,
                status="completed",
                first_received_at=BASE_TIME + timedelta(seconds=2),
                last_received_at=BASE_TIME + timedelta(seconds=2),
            )
        )
        session.add(
            OperationalTwinEvent(
                twin_id=1,
                device_id=1,
                projection_id="projection-7",
                event_type="GLOBAL_SEVERITY_CHANGED",
                severity="CRITICAL",
                reason_codes=["MAIN_POWER_UNAVAILABLE"],
                source_event_id="uplink-4a12",
                boot_id="BOOT-7",
                sequence_number=42,
                observed_at=BASE_TIME,
                projected_at=BASE_TIME + timedelta(seconds=3),
                policy_version="operational-policy-v1",
            )
        )
        await session.commit()

        listing = await operational_decisions(limit=100, session=session)
        detail = await operational_decision_detail(7, session=session)
        trace = await operational_decision_trace(7, session=session)

        assert listing["decisions"][0]["hive_name"] == "Ruche-4A12"
        assert detail["observation"]["source"] == "chirpstack"
        assert detail["observation"]["correlation_id"] is None
        assert detail["availability"]["rule_codes"] is False
        assert detail["rules"][0]["rule_code"] is None
        assert next(step for step in trace["steps"] if step["step"] == "IDEMPOTENCY")["status"] == "COMPLETED"
        assert trace["steps"][-1]["occurred_at"].replace(tzinfo=timezone.utc) == BASE_TIME + timedelta(seconds=3)
        assert "POWER_001" not in str(trace)

    await engine.dispose()
