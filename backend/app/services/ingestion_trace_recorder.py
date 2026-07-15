from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.models.models import IngestionTrace, IngestionTraceStep


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class TraceStepDraft:
    stage: str
    component: str
    status: str
    started_at: datetime
    completed_at: datetime
    details: dict[str, Any] = field(default_factory=dict)


class IngestionTraceRecorder:
    """Collects structured evidence without coupling domain services to SQL."""

    def __init__(self, envelope: RawIoTEnvelope) -> None:
        self.envelope = envelope
        self.started_at = _utcnow()
        self._steps: list[TraceStepDraft] = []

    @staticmethod
    def start_step() -> datetime:
        return _utcnow()

    def record(
        self,
        stage: str,
        component: str,
        status: str,
        *,
        started_at: datetime | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        completed_at = _utcnow()
        self._steps.append(TraceStepDraft(
            stage=stage,
            component=component,
            status=status,
            started_at=started_at or completed_at,
            completed_at=completed_at,
            details=details or {},
        ))

    def skip(self, stages: list[tuple[str, str]], reason: str) -> None:
        for stage, component in stages:
            self.record(
                stage,
                component,
                "SKIPPED",
                details={"reason": reason},
            )

    async def persist(
        self,
        session: AsyncSession,
        *,
        final_status: str,
        command: MeasurementCommand | None = None,
        processed_event_id: int | None = None,
        validation_trace_id: int | None = None,
        device_id: int | None = None,
        hive_id: int | None = None,
        measurement_id: int | None = None,
        validation_decision: str | None = None,
        final_details: dict[str, Any] | None = None,
    ) -> IngestionTrace:
        completed_at = _utcnow()
        trace = IngestionTrace(
            public_id=f"ING-{self.envelope.correlation_id}",
            correlation_id=self.envelope.correlation_id,
            source=self.envelope.source,
            ingestion_transport=self.envelope.transport,
            source_event_id=command.source_event_id if command else None,
            processed_event_id=processed_event_id,
            validation_trace_id=validation_trace_id,
            device_id=device_id,
            hive_id=hive_id,
            measurement_id=measurement_id,
            final_status=final_status,
            validation_decision=validation_decision,
            started_at=self.started_at,
            completed_at=completed_at,
            total_duration_ms=self._duration_ms(self.started_at, completed_at),
            raw_envelope=self.envelope.model_dump(mode="json"),
            command_payload=command.model_dump(mode="json") if command else None,
            final_details=final_details or {},
        )
        session.add(trace)
        await session.flush()
        session.add_all([
            self._step_model(trace.id, sequence, step)
            for sequence, step in enumerate(self._steps, start=1)
        ])
        await session.flush()
        return trace

    async def append_persisted_step(
        self,
        session: AsyncSession,
        trace: IngestionTrace,
        *,
        stage: str,
        component: str,
        status: str,
        started_at: datetime,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.record(
            stage,
            component,
            status,
            started_at=started_at,
            details=details,
        )
        draft = self._steps[-1]
        session.add(self._step_model(trace.id, len(self._steps), draft))
        trace.completed_at = draft.completed_at
        trace.total_duration_ms = self._duration_ms(trace.started_at, draft.completed_at)
        session.add(trace)
        await session.flush()

    @staticmethod
    def _step_model(
        ingestion_trace_id: int,
        sequence: int,
        step: TraceStepDraft,
    ) -> IngestionTraceStep:
        return IngestionTraceStep(
            ingestion_trace_id=ingestion_trace_id,
            sequence=sequence,
            stage=step.stage,
            component=step.component,
            status=step.status,
            started_at=step.started_at,
            completed_at=step.completed_at,
            duration_ms=IngestionTraceRecorder._duration_ms(
                step.started_at,
                step.completed_at,
            ),
            details=step.details,
        )

    @staticmethod
    def _duration_ms(started_at: datetime, completed_at: datetime) -> float:
        return round(max(0.0, (completed_at - started_at).total_seconds() * 1000), 3)
