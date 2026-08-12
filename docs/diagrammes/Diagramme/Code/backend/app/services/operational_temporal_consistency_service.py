from __future__ import annotations

from datetime import datetime, timezone

from app.domain.operational_observation_command import OperationalObservationCommand
from app.domain.operational_temporal import (
    LastReliableOperationalEvent,
    OperationalTemporalDecision,
    OperationalTemporalEvaluation,
    OperationalTemporalPolicy,
)


class OperationalTemporalConsistencyService:
    """Evaluates ordering and freshness without applying any business state transition."""

    def evaluate(
        self,
        command: OperationalObservationCommand,
        last_reliable_event: LastReliableOperationalEvent | None,
        policy: OperationalTemporalPolicy,
    ) -> OperationalTemporalEvaluation:
        command = command.model_copy(
            update={
                "observed_at": self._as_utc(command.observed_at),
                "broker_enqueued_at": (
                    self._as_utc(command.broker_enqueued_at)
                    if command.broker_enqueued_at is not None
                    else None
                ),
                "received_at": self._as_utc(command.received_at),
            }
        )
        if last_reliable_event is not None:
            last_reliable_event = LastReliableOperationalEvent(
                boot_id=last_reliable_event.boot_id,
                sequence_number=last_reliable_event.sequence_number,
                observed_at=self._as_utc(last_reliable_event.observed_at),
            )

        intrinsic_result = self._evaluate_intrinsic_dates(command, policy)
        if intrinsic_result is not None:
            return intrinsic_result

        ordering_result, warnings = self._evaluate_order(
            command,
            last_reliable_event,
            policy,
        )
        if ordering_result is not None:
            return ordering_result
        upstream_delay = None
        consumer_delay = None
        if command.broker_enqueued_at is not None:
            upstream_delay = command.broker_enqueued_at - command.observed_at
            consumer_delay = command.received_at - command.broker_enqueued_at
            if upstream_delay > policy.max_upstream_delay:
                warnings.append("UPSTREAM_LATENCY_HIGH")
            if consumer_delay > policy.max_consumer_delay:
                warnings.append("CONSUMER_LATENCY_HIGH")

        total_delay = command.received_at - command.observed_at
        if total_delay > policy.max_projection_age:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.LATE_HISTORICAL_ONLY,
                reason_code="OBSERVATION_TOO_OLD_FOR_PROJECTION",
                warnings=tuple(warnings),
                upstream_delay=upstream_delay,
                consumer_delay=consumer_delay,
                total_delay=total_delay,
            )

        return OperationalTemporalEvaluation(
            decision=OperationalTemporalDecision.TEMPORALLY_ACCEPTED,
            warnings=tuple(warnings),
            upstream_delay=upstream_delay,
            consumer_delay=consumer_delay,
            total_delay=total_delay,
        )

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        """Give DB timestamps and source timestamps one comparison reference."""
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    @staticmethod
    def _evaluate_intrinsic_dates(
        command: OperationalObservationCommand,
        policy: OperationalTemporalPolicy,
    ) -> OperationalTemporalEvaluation | None:
        if command.observed_at > command.received_at + policy.future_tolerance:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.TEMPORAL_QUARANTINE,
                reason_code="OBSERVATION_IN_FUTURE",
            )

        if command.broker_enqueued_at is None:
            return None

        if command.broker_enqueued_at + policy.clock_tolerance < command.observed_at:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.TEMPORAL_QUARANTINE,
                reason_code="BROKER_TIMESTAMP_BEFORE_OBSERVATION",
            )
        if command.received_at < command.broker_enqueued_at:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.TEMPORAL_QUARANTINE,
                reason_code="BACKEND_TIMESTAMP_BEFORE_BROKER",
            )
        return None

    @staticmethod
    def _evaluate_order(
        command: OperationalObservationCommand,
        last_reliable_event: LastReliableOperationalEvent | None,
        policy: OperationalTemporalPolicy,
    ) -> tuple[OperationalTemporalEvaluation | None, list[str]]:
        if last_reliable_event is None:
            return None, []

        if command.boot_id != last_reliable_event.boot_id:
            if command.observed_at < last_reliable_event.observed_at - policy.clock_tolerance:
                return OperationalTemporalEvaluation(
                    decision=OperationalTemporalDecision.TEMPORAL_QUARANTINE,
                    reason_code="BOOT_CHANGED_WITH_OLD_TIMESTAMP",
                ), []
            return None, ["BOOT_CHANGED"]

        if command.sequence_number < last_reliable_event.sequence_number:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.LATE_HISTORICAL_ONLY,
                reason_code="OUT_OF_ORDER_SEQUENCE",
            ), []
        if command.sequence_number == last_reliable_event.sequence_number:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.TEMPORAL_QUARANTINE,
                reason_code="SEQUENCE_ALREADY_PROCESSED",
            ), []
        if command.observed_at < last_reliable_event.observed_at:
            return OperationalTemporalEvaluation(
                decision=OperationalTemporalDecision.LATE_HISTORICAL_ONLY,
                reason_code="OUT_OF_ORDER_OBSERVED_AT",
            ), []
        if command.sequence_number > last_reliable_event.sequence_number + 1:
            return None, ["SEQUENCE_GAP"]
        return None, []
