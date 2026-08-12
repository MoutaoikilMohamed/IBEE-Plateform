from __future__ import annotations

import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.models.models import TestCampaign as CampaignModel
from app.models.models import TestCaseResult as CaseResultModel
from app.quality.junit_importer import JUnitCampaignImporter, JUnitImportMetadata


REPORT_XML = """<?xml version="1.0" encoding="utf-8"?>
<testsuites>
  <testsuite name="pytest" tests="3" failures="1" errors="0" skipped="1" time="0.9" timestamp="2026-07-14T10:00:00+00:00">
    <testcase classname="tests.unit.test_iot_adapters" name="test_chirpstack_mapping" time="0.1" />
    <testcase classname="tests.integration.test_twin_persistence_flow" name="test_candidate_preserves_twin" time="0.3"><skipped message="not available" /></testcase>
    <testcase classname="tests.unit.test_validation_engine" name="test_rejects_invalid_humidity" time="0.5"><failure message="expected rejected">AssertionError</failure></testcase>
  </testsuite>
</testsuites>"""


def test_junit_import_creates_a_reconciled_immutable_campaign() -> None:
    asyncio.run(_import_scenario())


async def _import_scenario() -> None:
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(
            lambda sync_connection: SQLModel.metadata.create_all(
                sync_connection,
                tables=[CampaignModel.__table__, CaseResultModel.__table__],
            )
        )

    async with factory() as session:
        async with session.begin():
            campaign = await JUnitCampaignImporter(session).import_xml(
                REPORT_XML,
                metadata=JUnitImportMetadata(
                    trigger_source="ci",
                    branch="feature/quality-proof",
                    commit_sha="a42f7c9",
                    environment_label="github-actions",
                ),
            )

        stored = (await session.execute(select(CampaignModel))).scalar_one()
        cases = (await session.execute(
            select(CaseResultModel).order_by(CaseResultModel.name)
        )).scalars().all()

        assert campaign.id == stored.id
        assert stored.status == "failed"
        assert stored.tests_total == 3
        assert stored.tests_passed == 1
        assert stored.tests_failed == 1
        assert stored.tests_errors == 0
        assert stored.tests_skipped == 1
        assert sum(case.status == "passed" for case in cases) == stored.tests_passed
        assert {case.pillar for case in cases} == {"pillar_1", "pillar_2", "pillar_3"}
        assert next(case for case in cases if case.status == "failed").failure_message == (
            "expected rejected\nAssertionError"
        )

    await engine.dispose()
