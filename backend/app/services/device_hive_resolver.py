from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.measurement_command import MeasurementCommand
from app.models.models import Device, Hive

DEFAULT_APICULTEUR_ID = 1


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class ResolvedDeviceHive:
    device: Device
    hive: Hive


class DeviceHiveResolver:
    """Resolves the business owner of a device without committing the transaction."""

    def __init__(self, session: AsyncSession, auto_provision: bool = True) -> None:
        self._session = session
        self._auto_provision = auto_provision

    async def resolve(self, command: MeasurementCommand) -> ResolvedDeviceHive:
        dev_eui = command.device_eui.lower()
        device = (
            await self._session.execute(select(Device).where(Device.dev_eui == dev_eui))
        ).scalars().first()

        if device is None:
            if not self._auto_provision:
                raise LookupError("UNKNOWN_DEVICE")
            device = Device(dev_eui=dev_eui, status="online", last_seen_at=_utcnow())
            self._session.add(device)
            await self._session.flush()

        if device.hive_id is None:
            if not self._auto_provision:
                raise LookupError("DEVICE_NOT_ASSIGNED_TO_HIVE")
            hive = Hive(
                name=f"Ruche-{device.dev_eui[-4:].upper()}",
                location_name="Auto-créée — à réassigner si nécessaire",
                apiculteur_id=DEFAULT_APICULTEUR_ID,
                is_active=True,
            )
            self._session.add(hive)
            await self._session.flush()
            device.hive_id = hive.id
        else:
            hive = await self._session.get(Hive, device.hive_id)
            if hive is None or hive.deleted_at is not None:
                raise LookupError("HIVE_NOT_FOUND")

        device.status = "online"
        device.last_seen_at = _utcnow()
        self._session.add(device)
        return ResolvedDeviceHive(device=device, hive=hive)

