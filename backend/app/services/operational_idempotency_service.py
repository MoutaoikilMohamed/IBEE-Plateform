from __future__ import annotations

import hashlib
import json
from typing import Protocol

from app.domain.operational_idempotency import OperationalIdempotencyDecision
from app.domain.operational_observation_command import OperationalObservationCommand


class OperationalProcessedEventRepository(Protocol):
    async def try_reserve(
        self,
        source_identity: str,
        observation_identity: str,
        payload_hash: str,
    ) -> OperationalIdempotencyDecision:
        """Atomically reserve an operational delivery or return its prior decision."""


class OperationalIdempotencyService:
    """Builds both identities and delegates their atomic reservation to PostgreSQL."""

    def __init__(self, repository: OperationalProcessedEventRepository) -> None:
        self._repository = repository

    async def evaluate(
        self,
        command: OperationalObservationCommand,
    ) -> OperationalIdempotencyDecision:
        source_identity = self.build_source_identity(command)
        observation_identity = self.build_observation_identity(command)
        payload_hash = self.build_payload_hash(command)
        return await self._repository.try_reserve(
            source_identity,
            observation_identity,
            payload_hash,
        )

    @staticmethod
    def build_source_identity(command: OperationalObservationCommand) -> str:
        if not command.source_event_id or not command.source_event_id.strip():
            raise ValueError("Operational observations require source_event_id")
        return f"{command.source}:{command.source_event_id.strip()}"

    @staticmethod
    def build_observation_identity(command: OperationalObservationCommand) -> str:
        return ":".join(
            (
                command.device_eui.lower(),
                command.boot_id,
                str(command.sequence_number),
            )
        )

    @staticmethod
    def build_payload_hash(command: OperationalObservationCommand) -> str:
        canonical_payload = {
            "device_eui": command.device_eui.lower(),
            "boot_id": command.boot_id,
            "sequence_number": command.sequence_number,
            "observed_at": command.observed_at.isoformat(),
            "signals": [
                signal.model_dump(mode="json")
                for signal in sorted(command.signals, key=lambda signal: signal.signal_type)
            ],
        }
        serialized = json.dumps(
            canonical_payload,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        return hashlib.sha256(serialized.encode("utf-8")).hexdigest()
