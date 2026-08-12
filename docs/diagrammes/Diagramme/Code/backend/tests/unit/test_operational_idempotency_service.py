from __future__ import annotations

import asyncio
from datetime import datetime, timezone

import pytest

from app.domain.operational_idempotency import (
    OperationalIdempotencyDecision,
    OperationalIdempotencyStatus,
)
from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    OperationalSignal,
    RadioContext,
)
from app.services.operational_idempotency_service import OperationalIdempotencyService


class FakeRepository:
    def __init__(self) -> None:
        self.arguments: tuple[str, str, str] | None = None

    async def try_reserve(
        self,
        source_identity: str,
        observation_identity: str,
        payload_hash: str,
    ) -> OperationalIdempotencyDecision:
        self.arguments = (source_identity, observation_identity, payload_hash)
        return OperationalIdempotencyDecision(
            status=OperationalIdempotencyStatus.NEW,
            processed_event_id=1,
            source_identity=source_identity,
            observation_identity=observation_identity,
            payload_hash=payload_hash,
        )


def _command(*, source_event_id: str = "uplink-789", reversed_signals: bool = False) -> OperationalObservationCommand:
    signals = [
        OperationalSignal(signal_type="HIVE_AT_REFERENCE", value=True, acquisition_status="OK"),
        OperationalSignal(signal_type="LID_CLOSED", value=True, acquisition_status="OK"),
        OperationalSignal(signal_type="MAIN_POWER_PRESENT", value=True, acquisition_status="OK"),
        OperationalSignal(signal_type="BACKUP_POWER_AVAILABLE", value=True, acquisition_status="OK"),
        OperationalSignal(signal_type="INSIDE_GEOFENCE", value=True, acquisition_status="OK"),
    ]
    return OperationalObservationCommand(
        device_eui="70B3D57ED0061234",
        source="chirpstack",
        source_event_id=source_event_id,
        observed_at=datetime(2026, 7, 20, 11, 40, 14, tzinfo=timezone.utc),
        received_at=datetime(2026, 7, 20, 11, 40, 20, tzinfo=timezone.utc),
        sequence_number=731,
        boot_id="BOOT-0042",
        firmware_version="1.0.3",
        signals=list(reversed(signals)) if reversed_signals else signals,
        radio_context=RadioContext(rssi=-92, snr=7.2, gateway_id="gateway-a"),
        correlation_id="correlation-1",
    )


def test_reserves_both_operational_identities() -> None:
    asyncio.run(_reserve_both_operational_identities())


async def _reserve_both_operational_identities() -> None:
    repository = FakeRepository()

    decision = await OperationalIdempotencyService(repository).evaluate(_command())

    assert decision.status is OperationalIdempotencyStatus.NEW
    assert repository.arguments is not None
    assert repository.arguments[0] == "chirpstack:uplink-789"
    assert repository.arguments[1] == "70b3d57ed0061234:BOOT-0042:731"


def test_payload_hash_is_independent_of_signal_list_order() -> None:
    assert (
        OperationalIdempotencyService.build_payload_hash(_command())
        == OperationalIdempotencyService.build_payload_hash(_command(reversed_signals=True))
    )


def test_source_identity_requires_a_non_blank_source_event_identifier() -> None:
    with pytest.raises(ValueError, match="source_event_id"):
        OperationalIdempotencyService.build_source_identity(_command(source_event_id=""))
