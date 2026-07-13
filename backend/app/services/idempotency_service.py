from __future__ import annotations

import hashlib
import json
from typing import Protocol

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand


class ProcessedEventRepository(Protocol):
    """Persistence port implemented later with PostgreSQL."""

    async def try_reserve(
        self,
        identity_key: str,
        payload_hash: str,
    ) -> IdempotencyDecision:
        """Reserve an event identity without committing the transaction."""


class IdempotencyService:
    """Builds a stable event identity and delegates its reservation to storage."""

    def __init__(self, repository: ProcessedEventRepository) -> None:
        self._repository = repository

    async def evaluate(self, command: MeasurementCommand) -> IdempotencyDecision:
        identity_key = self.build_identity_key(command)
        if identity_key is None:
            return IdempotencyDecision(
                status=IdempotencyStatus.NOT_APPLICABLE,
                reason_code="STRONG_IDENTITY_UNAVAILABLE",
            )

        payload_hash = self.build_payload_hash(command)
        return await self._repository.try_reserve(identity_key, payload_hash)

    @staticmethod
    def build_identity_key(command: MeasurementCommand) -> str | None:
        if not command.source_event_id or not command.source_event_id.strip():
            return None
        return f"{command.source}:{command.source_event_id.strip()}"

    @staticmethod
    def build_payload_hash(command: MeasurementCommand) -> str:
        """Hash stable business fields; transport metadata is intentionally excluded."""

        canonical_payload = {
            "device_eui": command.device_eui,
            "observed_at": command.observed_at.isoformat(),
            "temperature_c": command.temperature_c,
            "humidity_pct": command.humidity_pct,
            "sound_level": command.sound_level,
            "door_open": command.door_open,
            "weight_kg": command.weight_kg,
            "gps_lat": command.gps_lat,
            "gps_lng": command.gps_lng,
            "battery_v": command.battery_v,
        }
        serialized = json.dumps(
            canonical_payload,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        return hashlib.sha256(serialized.encode("utf-8")).hexdigest()
