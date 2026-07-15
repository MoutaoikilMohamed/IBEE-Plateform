from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app.api.routes_technician import chirpstack_source_health
from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand
from app.domain.validation import ValidationDecision, ValidationResult
from app.models.models import (
    Apiculteur,
    CandidateReviewDecision,
    Device,
    Hive,
    HiveTwin,
    HiveTwinMetric,
    HiveThreshold,
    IngestionQuarantine,
    Measurement,
    ObservationCandidate,
    ProcessedEvent,
    TwinEvent,
    ValidationTrace,
)
from app.services.candidate_review_service import CandidateReviewService
from app.services.persistence_coordinator import PersistenceCoordinator


NOW = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)


def test_accepted_measurement_creates_a_reliable_twin_projection() -> None:
    asyncio.run(_accepted_projection_scenario())


def test_suspicious_measurement_does_not_modify_the_twin() -> None:
    asyncio.run(_suspicious_measurement_scenario())


def test_partial_measurement_preserves_existing_twin_metrics() -> None:
    asyncio.run(_partial_measurement_scenario())


def test_chirpstack_source_health_is_calculated_from_chirpstack_traces() -> None:
    asyncio.run(_chirpstack_source_health_scenario())


def test_confirming_an_older_candidate_preserves_the_current_twin() -> None:
    asyncio.run(_older_candidate_review_scenario())


def test_rejecting_a_candidate_records_an_immutable_decision() -> None:
    asyncio.run(_candidate_quarantine_scenario())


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
            ingestion_transport="kafka",
        )
        await session.commit()

        twin = (await session.execute(select(HiveTwin))).scalar_one()
        metrics = (await session.execute(select(HiveTwinMetric))).scalars().all()
        events = (await session.execute(select(TwinEvent))).scalars().all()
        measurements = (await session.execute(select(Measurement))).scalars().all()
        traces = (await session.execute(select(ValidationTrace))).scalars().all()

        assert outcome.status == "accepted"
        assert len(measurements) == 1
        assert twin.health_status == "critical"
        assert twin.connectivity_status == "online"
        assert {metric.metric_name for metric in metrics} == {
            "temperature_c", "humidity_pct", "battery_v"
        }
        assert any(event.event_type == "HEALTH_STATUS_CHANGED" for event in events)
        assert any(event.event_type == "CONNECTIVITY_STATUS_CHANGED" for event in events)
        assert traces[0].source == "simulator"
        assert traces[0].ingestion_transport == "kafka"
        assert traces[0].processing_latency_ms is not None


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

        newer_partial = _command(temperature_c=32.0).model_copy(update={
            "observed_at": NOW,
            "source_event_id": "newer-partial-measurement",
        })
        await coordinator.persist_validation(
            newer_partial,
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


async def _chirpstack_source_health_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        session.add_all([
            ValidationTrace(
                device_id=device.id,
                hive_id=hive.id,
                source="chirpstack",
                ingestion_transport="kafka",
                processing_latency_ms=120.0,
                decision="accepted",
                ruleset_version="validation-rules-v1",
                score=1.0,
                command_payload={"source": "chirpstack", "temperature_c": 28.0},
                result_payload={},
            ),
            ValidationTrace(
                device_id=device.id,
                hive_id=hive.id,
                source="chirpstack",
                ingestion_transport="webhook",
                processing_latency_ms=280.0,
                decision="rejected",
                ruleset_version="validation-rules-v1",
                score=0.0,
                command_payload={"source": "chirpstack", "humidity_pct": 130.0},
                result_payload={},
            ),
            ValidationTrace(
                device_id=device.id,
                hive_id=hive.id,
                source="mqtt",
                ingestion_transport="mqtt",
                processing_latency_ms=50.0,
                decision="accepted",
                ruleset_version="validation-rules-v1",
                score=1.0,
                command_payload={"source": "mqtt", "temperature_c": 25.0},
                result_payload={},
            ),
        ])
        await session.commit()

        payload = await chirpstack_source_health(session=session, _={})

        assert payload["health_24h"]["traces_total"] == 2
        assert payload["health_24h"]["accepted"] == 1
        assert payload["health_24h"]["rejected"] == 1
        assert payload["health_24h"]["average_processing_latency_ms"] == 200.0
        assert len(payload["recent_activity"]) == 2
        assert payload["status"]["last_transport"] in {"kafka", "webhook"}


async def _older_candidate_review_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        coordinator = PersistenceCoordinator(session)
        current = _command(temperature_c=30.0).model_copy(update={
            "observed_at": NOW,
            "source_event_id": "current-measurement",
        })
        candidate_command = _command(temperature_c=55.0).model_copy(update={
            "observed_at": NOW - timedelta(minutes=15),
            "source_event_id": "older-candidate",
        })

        await coordinator.persist_validation(
            current,
            _result(ValidationDecision.ACCEPTED),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await coordinator.persist_validation(
            candidate_command,
            _result(ValidationDecision.SUSPICIOUS),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        candidate = (await session.execute(select(ObservationCandidate))).scalar_one()
        twin_before = (await session.execute(select(HiveTwin))).scalar_one()
        revision_before = twin_before.revision
        outcome = await CandidateReviewService(session).review(
            candidate_id=candidate.id,
            action="confirm",
            reason_code="context_consistent",
            reviewer_id=999,
            note="Contexte terrain vérifié",
        )
        await session.commit()

        metric = (await session.execute(
            select(HiveTwinMetric).where(HiveTwinMetric.metric_name == "temperature_c")
        )).scalar_one()
        twin_after = (await session.execute(select(HiveTwin))).scalar_one()
        decision = (await session.execute(select(CandidateReviewDecision))).scalar_one()

        assert outcome.projection_status == "historical_only"
        assert outcome.projected_fields == ()
        assert metric.current_value == 30.0
        assert metric.observed_at.replace(tzinfo=timezone.utc) == NOW
        assert twin_after.revision == revision_before
        assert len((await session.execute(select(Measurement))).scalars().all()) == 2
        assert decision.projection_status == "historical_only"
        assert decision.twin_revision_before == decision.twin_revision_after


async def _candidate_quarantine_scenario() -> None:
    async with _database_session() as session:
        device, hive = await _seed_hive(session)
        await PersistenceCoordinator(session).persist_validation(
            _command(weight_kg=72.0),
            _result(ValidationDecision.SUSPICIOUS),
            device=device,
            hive_id=hive.id,
            apiculteur_id=hive.apiculteur_id,
            idempotency=IdempotencyDecision(status=IdempotencyStatus.NOT_APPLICABLE),
        )
        await session.commit()

        candidate = (await session.execute(select(ObservationCandidate))).scalar_one()
        outcome = await CandidateReviewService(session).review(
            candidate_id=candidate.id,
            action="quarantine",
            reason_code="sensor_fault",
            reviewer_id=999,
            note="Capteur débranché lors du contrôle",
        )
        await session.commit()

        decision = (await session.execute(select(CandidateReviewDecision))).scalar_one()
        quarantine = (await session.execute(select(IngestionQuarantine))).scalar_one()
        refreshed_candidate = await session.get(ObservationCandidate, candidate.id)

        assert outcome.projection_status == "twin_unchanged"
        assert refreshed_candidate.review_status == "quarantined"
        assert decision.action == "rejected"
        assert decision.reason_code == "sensor_fault"
        assert quarantine.reason_code == "TECHNICIAN_QUARANTINE"
        assert (await session.execute(select(Measurement))).scalars().all() == []
        assert (await session.execute(select(HiveTwin))).scalars().all() == []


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
                    CandidateReviewDecision.__table__,
                    IngestionQuarantine.__table__,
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
