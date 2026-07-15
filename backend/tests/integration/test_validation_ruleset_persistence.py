from __future__ import annotations

import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.models.models import ValidationRuleset
from app.services.ruleset_service import initialize_active_ruleset
from app.validation.rule_catalog import DEFAULT_RULESET


def test_default_ruleset_is_seeded_as_an_immutable_database_snapshot() -> None:
    asyncio.run(_ruleset_seed_scenario())


async def _ruleset_seed_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[ValidationRuleset.__table__],
            )
        )

    async with factory() as session:
        async with session.begin():
            active = await initialize_active_ruleset(session)

        stored = (await session.execute(select(ValidationRuleset))).scalar_one()
        assert active.version == DEFAULT_RULESET.version
        assert stored.status == "active"
        assert stored.checksum == DEFAULT_RULESET.checksum()
        assert stored.configuration == DEFAULT_RULESET.model_dump(mode="json")

    await engine.dispose()
