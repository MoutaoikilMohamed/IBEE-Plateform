from __future__ import annotations

import asyncio
from datetime import datetime, timezone

import pytest

from app.domain.operational_context import OperationalContextResolutionError
from app.domain.operational_observation_command import (
    OperationalObservationCommand,
    OperationalSignal,
    RadioContext,
)
from app.models.models import Device, Hive, OperationalProfile
from app.services.operational_device_hive_resolver import OperationalDeviceHiveResolver


class FakeOperationalContextRepository:
    def __init__(
        self,
        device: Device | None,
        hive: Hive | None,
        profile: OperationalProfile | None,
    ) -> None:
        self.device = device
        self.hive = hive
        self.profile = profile

    async def get_device_by_eui(self, device_eui: str) -> Device | None:
        return self.device

    async def get_hive(self, hive_id: int) -> Hive | None:
        return self.hive

    async def get_profile(self, profile_id: int) -> OperationalProfile | None:
        return self.profile


def _command() -> OperationalObservationCommand:
    observed_at = datetime(2026, 7, 22, 10, 0, tzinfo=timezone.utc)
    return OperationalObservationCommand(
        device_eui="70b3d57ed0061234",
        source="chirpstack",
        source_event_id="uplink-789",
        observed_at=observed_at,
        received_at=observed_at,
        sequence_number=1,
        boot_id="BOOT-42",
        firmware_version="1.0.3",
        signals=[
            OperationalSignal(signal_type="HIVE_AT_REFERENCE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="LID_CLOSED", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="MAIN_POWER_PRESENT", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="BACKUP_POWER_AVAILABLE", value=True, acquisition_status="OK"),
            OperationalSignal(signal_type="INSIDE_GEOFENCE", value=True, acquisition_status="OK"),
        ],
        radio_context=RadioContext(),
        correlation_id="corr-1",
    )


def _resolver(
    device: Device | None = None,
    hive: Hive | None = None,
    profile: OperationalProfile | None = None,
) -> OperationalDeviceHiveResolver:
    return OperationalDeviceHiveResolver(FakeOperationalContextRepository(device, hive, profile))


def test_resolves_an_allowed_device_hive_and_profile() -> None:
    async def scenario() -> None:
        device = Device(id=1, dev_eui="70b3d57ed0061234", hive_id=7, status="online")
        hive = Hive(id=7, name="Ruche 7", apiculteur_id=1, operational_profile_id=3)
        profile = OperationalProfile(id=3, name="standard", version="1.0.0")

        context = await _resolver(device, hive, profile).resolve(_command())

        assert context.hive.id == 7
        assert context.profile.version == "1.0.0"

    asyncio.run(scenario())


def test_rejects_an_unknown_device() -> None:
    async def scenario() -> None:
        with pytest.raises(OperationalContextResolutionError) as error:
            await _resolver().resolve(_command())

        assert error.value.code == "DEVICE_NOT_REGISTERED"

    asyncio.run(scenario())


def test_rejects_a_device_without_hive_coupling() -> None:
    async def scenario() -> None:
        device = Device(id=1, dev_eui="70b3d57ed0061234", status="online")

        with pytest.raises(OperationalContextResolutionError) as error:
            await _resolver(device=device).resolve(_command())

        assert error.value.code == "DEVICE_NOT_COUPLED_TO_HIVE"

    asyncio.run(scenario())


def test_rejects_a_payload_hive_that_conflicts_with_registered_coupling() -> None:
    async def scenario() -> None:
        device = Device(id=1, dev_eui="70b3d57ed0061234", hive_id=7, status="online")
        hive = Hive(id=7, name="Ruche 7", apiculteur_id=1, operational_profile_id=3)
        profile = OperationalProfile(id=3, name="standard", version="1.0.0")

        with pytest.raises(OperationalContextResolutionError) as error:
            await _resolver(device, hive, profile).resolve(_command(), declared_hive_id=2)

        assert error.value.code == "HIVE_CONFLICT"

    asyncio.run(scenario())


def test_rejects_a_hive_without_operational_profile() -> None:
    async def scenario() -> None:
        device = Device(id=1, dev_eui="70b3d57ed0061234", hive_id=7, status="online")
        hive = Hive(id=7, name="Ruche 7", apiculteur_id=1)

        with pytest.raises(OperationalContextResolutionError) as error:
            await _resolver(device, hive, None).resolve(_command())

        assert error.value.code == "OPERATIONAL_PROFILE_NOT_ATTACHED"

    asyncio.run(scenario())
