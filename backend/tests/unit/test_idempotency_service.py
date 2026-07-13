from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.domain.idempotency import IdempotencyDecision, IdempotencyStatus
from app.domain.measurement_command import MeasurementCommand
from app.services.idempotency_service import IdempotencyService


class FakeProcessedEventRepository:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []

    async def try_reserve(
        self,
        identity_key: str,
        payload_hash: str,
    ) -> IdempotencyDecision:
        self.calls.append((identity_key, payload_hash))
        return IdempotencyDecision(
            status=IdempotencyStatus.NEW,
            processed_event_id=1,
            identity_key=identity_key,
            payload_hash=payload_hash,
        )


def make_command(
    *,
    source_event_id: str | None = "uplink-789",
    received_at: datetime | None = None,
    rssi: float | None = None,
) -> MeasurementCommand:
    observed_at = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)
    return MeasurementCommand(
        device_eui="70b3d57ed0061234",
        source="chirpstack",
        source_event_id=source_event_id,
        observed_at=observed_at,
        received_at=received_at or observed_at,
        correlation_id="test-correlation-id",
        temperature_c=27.4,
        rssi=rssi,
    )


class IdempotencyServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_returns_not_applicable_without_a_source_event_id(self) -> None:
        repository = FakeProcessedEventRepository()
        service = IdempotencyService(repository)

        decision = await service.evaluate(make_command(source_event_id=None))

        self.assertEqual(decision.status, IdempotencyStatus.NOT_APPLICABLE)
        self.assertEqual(decision.reason_code, "STRONG_IDENTITY_UNAVAILABLE")
        self.assertEqual(repository.calls, [])

    async def test_builds_a_namespaced_identity_and_reserves_it(self) -> None:
        repository = FakeProcessedEventRepository()
        service = IdempotencyService(repository)

        decision = await service.evaluate(make_command())

        self.assertEqual(decision.status, IdempotencyStatus.NEW)
        self.assertEqual(repository.calls[0][0], "chirpstack:uplink-789")

    async def test_payload_hash_ignores_transport_metadata(self) -> None:
        first = make_command(
            received_at=datetime(2026, 7, 13, 10, 1, tzinfo=timezone.utc),
            rssi=-90.0,
        )
        second = make_command(
            received_at=datetime(2026, 7, 13, 10, 2, tzinfo=timezone.utc),
            rssi=-72.0,
        )

        self.assertEqual(
            IdempotencyService.build_payload_hash(first),
            IdempotencyService.build_payload_hash(second),
        )
