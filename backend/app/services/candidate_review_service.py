from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.measurement_command import MeasurementCommand
from app.models.models import (
    CandidateReviewDecision,
    Device,
    Hive,
    IngestionQuarantine,
    Measurement,
    ObservationCandidate,
    TwinEvent,
)
from app.services.twin_projection_service import TwinProjectionService


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CandidateNotFoundError(LookupError):
    pass


class CandidateAlreadyReviewedError(RuntimeError):
    pass


class CandidateReferenceError(RuntimeError):
    pass


@dataclass(frozen=True)
class CandidateReviewOutcome:
    candidate_id: int
    status: str
    projection_status: str
    projected_fields: tuple[str, ...] = ()
    measurement_id: int | None = None
    hive_id: int | None = None
    twin_revision_before: int | None = None
    twin_revision_after: int | None = None

    def as_dict(self) -> dict:
        return {
            "candidate_id": self.candidate_id,
            "status": self.status,
            "projection_status": self.projection_status,
            "projected_fields": list(self.projected_fields),
            "measurement_id": self.measurement_id,
            "hive_id": self.hive_id,
            "twin_revision_before": self.twin_revision_before,
            "twin_revision_after": self.twin_revision_after,
        }


class CandidateReviewService:
    """Applies one auditable human decision to a suspicious observation."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def review(
        self,
        *,
        candidate_id: int,
        action: str,
        reason_code: str,
        reviewer_id: int,
        note: str | None,
    ) -> CandidateReviewOutcome:
        candidate = (await self._session.execute(
            select(ObservationCandidate)
            .where(ObservationCandidate.id == candidate_id)
            .with_for_update()
        )).scalars().first()
        if candidate is None:
            raise CandidateNotFoundError
        if candidate.review_status != "pending":
            raise CandidateAlreadyReviewedError

        reviewed_at = _utcnow()
        candidate.reviewed_by_id = reviewer_id
        candidate.review_note = note
        candidate.reviewed_at = reviewed_at

        if action == "quarantine":
            candidate.review_status = "quarantined"
            self._session.add(candidate)
            self._session.add(IngestionQuarantine(
                processed_event_id=candidate.processed_event_id,
                device_id=candidate.device_id,
                hive_id=candidate.hive_id,
                stage="manual_review",
                reason_code="TECHNICIAN_QUARANTINE",
                command_payload=candidate.command_payload,
                validation_payload=candidate.validation_payload,
            ))
            self._session.add(CandidateReviewDecision(
                candidate_id=candidate.id,
                reviewer_id=reviewer_id,
                action="rejected",
                reason_code=reason_code,
                note=note,
                projection_status="twin_unchanged",
                reviewed_at=reviewed_at,
            ))
            return CandidateReviewOutcome(
                candidate_id=candidate.id,
                status=candidate.review_status,
                projection_status="twin_unchanged",
                hive_id=candidate.hive_id,
            )

        command = MeasurementCommand.model_validate(candidate.command_payload)
        device = await self._session.get(Device, candidate.device_id)
        hive = await self._session.get(Hive, candidate.hive_id)
        if device is None or hive is None:
            raise CandidateReferenceError

        measurement = self._build_measurement(command, device, hive.apiculteur_id)
        self._session.add(measurement)
        await self._session.flush()

        projection = await TwinProjectionService(
            self._session
        ).project_accepted_with_outcome(command, measurement, hive.id)
        candidate.review_status = "confirmed"
        self._session.add(candidate)

        projection_status = "historical_only" if projection.historical_only else "twin_updated"
        self._session.add(CandidateReviewDecision(
            candidate_id=candidate.id,
            reviewer_id=reviewer_id,
            action="confirmed",
            reason_code=reason_code,
            note=note,
            measurement_id=measurement.id,
            twin_id=projection.twin.id,
            projection_status=projection_status,
            projected_fields=list(projection.projected_fields),
            twin_revision_before=projection.revision_before,
            twin_revision_after=projection.revision_after,
            reviewed_at=reviewed_at,
        ))
        if projection.projected_fields:
            self._session.add(TwinEvent(
                twin_id=projection.twin.id,
                event_type="CANDIDATE_CONFIRMED",
                new_value="manual_operator_confirmation",
                measurement_id=measurement.id,
                source_event_id=command.source_event_id,
                policy_version=projection.twin.policy_version,
            ))

        return CandidateReviewOutcome(
            candidate_id=candidate.id,
            status=candidate.review_status,
            projection_status=projection_status,
            projected_fields=projection.projected_fields,
            measurement_id=measurement.id,
            hive_id=hive.id,
            twin_revision_before=projection.revision_before,
            twin_revision_after=projection.revision_after,
        )

    @staticmethod
    def _build_measurement(
        command: MeasurementCommand,
        device: Device,
        apiculteur_id: int | None,
    ) -> Measurement:
        return Measurement(
            device_id=device.id,
            apiculteur_id=apiculteur_id,
            ts=command.observed_at,
            temperature_c=command.temperature_c,
            humidity_pct=command.humidity_pct,
            sound_level=command.sound_level,
            door_open=command.door_open,
            weight_kg=command.weight_kg,
            gps_lat=command.gps_lat,
            gps_lng=command.gps_lng,
            battery_v=command.battery_v,
            rssi=round(command.rssi) if command.rssi is not None else None,
            snr=command.snr,
        )
