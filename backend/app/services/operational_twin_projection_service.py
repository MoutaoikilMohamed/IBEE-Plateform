from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.operational_decision import (
    LocalOperationalDecision,
    OperationalDecisionOutcome,
)
from app.domain.operational_observation_command import OperationalObservationCommand
from app.domain.operational_signal_admissibility import (
    OperationalSignalAdmissibilityEvaluation,
    SignalAdmissibilityResult,
)
from app.models.models import (
    OperationalTwin,
    OperationalDecisionTrace,
    OperationalTwinEvent,
    OperationalTwinSignal,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


@dataclass(frozen=True)
class OperationalTwinProjectionOutcome:
    status: str
    twin_id: int
    projection_id: str
    revision_before: int
    revision_after: int
    changed_signals: tuple[str, ...]
    global_severity_changed: bool
    projected_at: datetime | None = None


class OperationalTwinProjectionService:
    """Atomically projects a trustworthy operational decision into one hive Twin.

    The service is deliberately called only after contract, idempotency, temporal,
    context and signal-admissibility checks have succeeded.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def project(
        self,
        command: OperationalObservationCommand,
        *,
        hive_id: int,
        device_id: int,
        operational_profile_id: int,
        admissibility: OperationalSignalAdmissibilityEvaluation,
        decision: OperationalDecisionOutcome,
        force_projection: bool = False,
    ) -> OperationalTwinProjectionOutcome:
        twin = await self._get_or_create_locked_twin(
            hive_id=hive_id,
            device_id=device_id,
            operational_profile_id=operational_profile_id,
            policy_version=decision.policy_version,
        )
        revision_before = twin.revision
        projection_id = str(uuid4())

        if not force_projection and not self._is_newer_than_twin(command, twin):
            return OperationalTwinProjectionOutcome(
                status="skipped_stale",
                twin_id=twin.id,
                projection_id=projection_id,
                revision_before=revision_before,
                revision_after=twin.revision,
                changed_signals=(),
                global_severity_changed=False,
                projected_at=None,
            )

        local_decisions = self._local_decisions_by_signal(decision)
        existing = await self._signals_by_type(twin.id)
        changed_signals: list[str] = []
        now = _utcnow()

        for result in admissibility.results:
            local = local_decisions[result.signal_type]
            signal = existing.get(result.signal_type)
            if signal is None:
                signal = OperationalTwinSignal(
                    twin_id=twin.id,
                    signal_type=result.signal_type,
                    current_state=result.state.value,
                    acquisition_status=result.acquisition_status,
                    admissible=result.admissible,
                    local_state=local.state,
                    local_severity=local.severity.name,
                    last_source_event_id=command.source_event_id,
                    last_observed_at=command.observed_at,
                    last_changed_at=now,
                )
                self._session.add(signal)
                changed_signals.append(result.signal_type)
                self._add_event(
                    twin=twin,
                    command=command,
                    projection_id=projection_id,
                    event_type="SIGNAL_INITIALIZED",
                    signal_type=result.signal_type,
                    previous_value=None,
                    new_value=result.state.value,
                    severity=local.severity.name,
                    reason_codes=local.reason_codes,
                )
                continue

            changed = self._signal_has_changed(signal, result, local)
            if changed:
                previous_value = signal.current_state
                signal.current_state = result.state.value
                signal.acquisition_status = result.acquisition_status
                signal.admissible = result.admissible
                signal.local_state = local.state
                signal.local_severity = local.severity.name
                signal.last_changed_at = now
                changed_signals.append(result.signal_type)
                self._add_event(
                    twin=twin,
                    command=command,
                    projection_id=projection_id,
                    event_type="SIGNAL_UPDATED",
                    signal_type=result.signal_type,
                    previous_value=previous_value,
                    new_value=result.state.value,
                    severity=local.severity.name,
                    reason_codes=local.reason_codes,
                )
            signal.last_source_event_id = command.source_event_id
            signal.last_observed_at = command.observed_at
            self._session.add(signal)

        global_severity_changed = twin.global_severity != decision.global_severity.name
        if global_severity_changed:
            self._add_event(
                twin=twin,
                command=command,
                projection_id=projection_id,
                event_type="GLOBAL_SEVERITY_CHANGED",
                signal_type=None,
                previous_value=twin.global_severity,
                new_value=decision.global_severity.name,
                severity=decision.global_severity.name,
                reason_codes=decision.primary_reasons,
            )

        if revision_before == 0:
            self._add_event(
                twin=twin,
                command=command,
                projection_id=projection_id,
                event_type="TWIN_INITIALIZED",
                signal_type=None,
                previous_value=None,
                new_value=decision.global_severity.name,
                severity=decision.global_severity.name,
                reason_codes=decision.primary_reasons,
            )

        twin.device_id = device_id
        twin.operational_profile_id = operational_profile_id
        twin.global_severity = decision.global_severity.name
        twin.policy_version = decision.policy_version
        twin.last_source_event_id = command.source_event_id
        twin.last_boot_id = command.boot_id
        twin.last_sequence_number = command.sequence_number
        twin.last_observed_at = command.observed_at
        twin.last_projected_at = now
        twin.revision += 1
        twin.updated_at = now
        self._session.add(twin)
        self._session.add(
            OperationalDecisionTrace(
                twin_id=twin.id,
                hive_id=hive_id,
                device_id=device_id,
                source_event_id=command.source_event_id,
                boot_id=command.boot_id,
                sequence_number=command.sequence_number,
                global_severity=decision.global_severity.name,
                energy_state=decision.energy.state,
                energy_severity=decision.energy.severity.name,
                position_state=decision.position.state,
                position_severity=decision.position.severity.name,
                lid_state=decision.lid.state,
                lid_severity=decision.lid.severity.name,
                primary_reasons=list(decision.primary_reasons),
                policy_version=decision.policy_version,
                observed_at=command.observed_at,
                evaluated_at=now,
            )
        )
        await self._session.flush()

        return OperationalTwinProjectionOutcome(
            status="initialized" if revision_before == 0 else "updated",
            twin_id=twin.id,
            projection_id=projection_id,
            revision_before=revision_before,
            revision_after=twin.revision,
            changed_signals=tuple(changed_signals),
            global_severity_changed=global_severity_changed,
            projected_at=now,
        )

    async def _get_or_create_locked_twin(
        self,
        *,
        hive_id: int,
        device_id: int,
        operational_profile_id: int,
        policy_version: str,
    ) -> OperationalTwin:
        statement = select(OperationalTwin).where(OperationalTwin.hive_id == hive_id).with_for_update()
        twin = (await self._session.execute(statement)).scalars().first()
        if twin is not None:
            return twin

        twin = OperationalTwin(
            hive_id=hive_id,
            device_id=device_id,
            operational_profile_id=operational_profile_id,
            policy_version=policy_version,
        )
        self._session.add(twin)
        await self._session.flush()
        return twin

    async def _signals_by_type(self, twin_id: int) -> dict[str, OperationalTwinSignal]:
        rows = (
            await self._session.execute(
                select(OperationalTwinSignal).where(OperationalTwinSignal.twin_id == twin_id)
            )
        ).scalars().all()
        return {row.signal_type: row for row in rows}

    @staticmethod
    def _is_newer_than_twin(command: OperationalObservationCommand, twin: OperationalTwin) -> bool:
        if twin.last_observed_at is None:
            return True
        if command.source_event_id == twin.last_source_event_id:
            return False
        if command.boot_id == twin.last_boot_id and twin.last_sequence_number is not None:
            return command.sequence_number > twin.last_sequence_number
        return _as_utc(command.observed_at) > _as_utc(twin.last_observed_at)

    @staticmethod
    def _signal_has_changed(
        signal: OperationalTwinSignal,
        result: SignalAdmissibilityResult,
        local: LocalOperationalDecision,
    ) -> bool:
        return any((
            signal.current_state != result.state.value,
            signal.acquisition_status != result.acquisition_status,
            signal.admissible != result.admissible,
            signal.local_state != local.state,
            signal.local_severity != local.severity.name,
        ))

    @staticmethod
    def _local_decisions_by_signal(
        decision: OperationalDecisionOutcome,
    ) -> dict[str, LocalOperationalDecision]:
        return {
            "MAIN_POWER_PRESENT": decision.energy,
            "BACKUP_POWER_AVAILABLE": decision.energy,
            "HIVE_AT_REFERENCE": decision.position,
            "INSIDE_GEOFENCE": decision.position,
            "LID_CLOSED": decision.lid,
        }

    def _add_event(
        self,
        *,
        twin: OperationalTwin,
        command: OperationalObservationCommand,
        projection_id: str,
        event_type: str,
        signal_type: str | None,
        previous_value: str | None,
        new_value: str | None,
        severity: str,
        reason_codes: tuple[str, ...],
    ) -> None:
        self._session.add(
            OperationalTwinEvent(
                twin_id=twin.id,
                device_id=twin.device_id,
                projection_id=projection_id,
                event_type=event_type,
                signal_type=signal_type,
                previous_value=previous_value,
                new_value=new_value,
                severity=severity,
                reason_codes=list(reason_codes),
                source_event_id=command.source_event_id,
                boot_id=command.boot_id,
                sequence_number=command.sequence_number,
                observed_at=command.observed_at,
                policy_version=twin.policy_version,
            )
        )
