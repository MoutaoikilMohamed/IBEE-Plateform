from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.models.models import Device


PROFILE_CONTRACT_VERSIONS: dict[str, str] = {
    "IBEE_SENSOR_V1": "1.0.0",
    "IBEE_SENSOR_V2": "2.0.0",
}


@dataclass(frozen=True)
class DeviceContractAssignment:
    device_id: int
    device_eui: str
    telemetry_profile: str
    contract_version: str


class DeviceContractResolver:
    """Resolves the contract provisioned for a known LoRaWAN device."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def resolve(self, device_eui: str) -> DeviceContractAssignment:
        normalized_eui = device_eui.lower()
        device = (
            await self._session.execute(
                select(Device).where(Device.dev_eui == normalized_eui)
            )
        ).scalars().first()

        if device is None:
            raise AdapterMappingError(
                "DEVICE_NOT_REGISTERED",
                f"no provisioned device exists for dev_eui='{normalized_eui}'",
            )

        expected_version = PROFILE_CONTRACT_VERSIONS.get(device.telemetry_profile)
        if expected_version is None:
            raise AdapterMappingError(
                "UNSUPPORTED_TELEMETRY_PROFILE",
                f"unsupported telemetry profile '{device.telemetry_profile}'",
            )

        if device.contract_version != expected_version:
            raise AdapterMappingError(
                "PROFILE_VERSION_MISMATCH",
                "the provisioned contract version does not match the telemetry profile",
                details={
                    "telemetry_profile": device.telemetry_profile,
                    "expected_contract_version": expected_version,
                    "actual_contract_version": device.contract_version,
                },
            )

        return DeviceContractAssignment(
            device_id=device.id,
            device_eui=device.dev_eui,
            telemetry_profile=device.telemetry_profile,
            contract_version=device.contract_version,
        )
