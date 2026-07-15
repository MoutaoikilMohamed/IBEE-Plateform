from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.api.routes_technician import get_latest_ingestion_trace
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.models.models import IngestionTrace, IngestionTraceStep
from app.services.ingestion_trace_recorder import IngestionTraceRecorder


def test_trace_recorder_persists_observed_and_skipped_steps_in_order() -> None:
    asyncio.run(_trace_recorder_scenario())


async def _trace_recorder_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[IngestionTrace.__table__, IngestionTraceStep.__table__],
            )
        )

    envelope = RawIoTEnvelope(
        source="simulator",
        transport="simulator",
        correlation_id="trace-test-1",
        received_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
        payload={"device_eui": "70b3d57ed0061234", "measurements": {"temperature": 28}},
    )
    recorder = IngestionTraceRecorder(envelope)
    recorder.record("RECEPTION", "IngestionService", "RECEIVED")
    recorder.record("IDEMPOTENCE", "IdempotencyService", "DUPLICATE")
    recorder.skip([
        ("VALIDATION", "ValidationEngine"),
        ("TWIN_PROJECTION", "TwinProjectionService"),
    ], "Doublon arrêté")

    async with factory() as session:
        async with session.begin():
            trace = await recorder.persist(
                session,
                final_status="duplicate",
                final_details={"twin_impact": "none"},
            )

        steps = (await session.execute(
            select(IngestionTraceStep).order_by(IngestionTraceStep.sequence)
        )).scalars().all()
        stored_trace = (await session.execute(select(IngestionTrace))).scalar_one()

        assert stored_trace.public_id == "ING-trace-test-1"
        assert stored_trace.final_status == "duplicate"
        assert stored_trace.total_duration_ms >= 0
        assert [step.sequence for step in steps] == [1, 2, 3, 4]
        assert [step.status for step in steps] == ["RECEIVED", "DUPLICATE", "SKIPPED", "SKIPPED"]
        assert steps[2].details["reason"] == "Doublon arrêté"

        await session.commit()
        realtime_started = recorder.start_step()
        async with session.begin():
            await recorder.append_persisted_step(
                session,
                trace,
                stage="REALTIME",
                component="SseCachePublisher",
                status="AVAILABLE",
                started_at=realtime_started,
                details={"delivery_acknowledged": False},
            )

        appended = (await session.execute(
            select(IngestionTraceStep)
            .where(IngestionTraceStep.stage == "REALTIME")
        )).scalar_one()
        assert appended.sequence == 5
        assert appended.details["delivery_acknowledged"] is False

        payload = await get_latest_ingestion_trace(session=session, _={})
        assert payload is not None
        assert payload["public_id"] == "ING-trace-test-1"
        assert [step["status"] for step in payload["steps"]] == [
            "RECEIVED", "DUPLICATE", "SKIPPED", "SKIPPED", "AVAILABLE",
        ]

    await engine.dispose()
