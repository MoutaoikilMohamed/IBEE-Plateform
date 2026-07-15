from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.domain.measurement_command import MeasurementCommand
from app.models.models import Device, ProcessedEvent
from app.services.idempotency_service import IdempotencyService
from app.services.pipeline_sandbox_service import PipelineSandboxService


def test_pipeline_sandbox_reuses_real_validation_without_persisting() -> None:
    asyncio.run(_sandbox_scenario())


async def _sandbox_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[ProcessedEvent.__table__, Device.__table__],
            )
        )

    observed_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "device_eui": "70B3D57ED0045678",
        "observed_at": observed_at,
        "event_id": "sandbox-event-1",
        "measurements": {
            "temperature": 28.0,
            "humidity": 61.0,
            "weightKg": 41.8,
            "battery_v": 3.9,
        },
    }

    async with factory() as session:
        result = await PipelineSandboxService(session).execute("simulator", payload)

        assert result["status"] == "completed"
        assert result["outcome"] == "accepted"
        assert result["idempotency"]["status"] == "new"
        assert result["validation"]["ruleset_version"] == "validation-rules-v1"
        assert result["twin_preview"]["projection_status"] == "AUTHORIZED"
        assert result["persistence"] == {
            "performed": False,
            "transaction_opened": False,
            "objects_created": [],
            "notifications_published": False,
        }
        assert (await session.execute(
            select(func.count(ProcessedEvent.id))
        )).scalar_one() == 0
        assert (await session.execute(
            select(func.count(Device.id))
        )).scalar_one() == 0

        command = MeasurementCommand.model_validate(result["command"])
        session.add(ProcessedEvent(
            identity_key=IdempotencyService.build_identity_key(command),
            payload_hash=IdempotencyService.build_payload_hash(command),
            status="completed",
        ))
        await session.commit()

        duplicate = await PipelineSandboxService(session).execute(
            "simulator",
            payload,
        )
        assert duplicate["status"] == "stopped"
        assert duplicate["outcome"] == "duplicate"
        assert duplicate["validation"] is None
        assert duplicate["twin_preview"]["projection_status"] == "BLOCKED_IDEMPOTENCY"
        assert (await session.execute(
            select(func.count(ProcessedEvent.id))
        )).scalar_one() == 1

    await engine.dispose()
