from __future__ import annotations

from typing import Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import Device, Hive, OperationalProfile


class OperationalContextRepository(Protocol):
    async def get_device_by_eui(self, device_eui: str) -> Device | None: ...

    async def get_hive(self, hive_id: int) -> Hive | None: ...

    async def get_profile(self, profile_id: int) -> OperationalProfile | None: ...


class SqlOperationalContextRepository:
    """PostgreSQL read adapter for the operational business context."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_device_by_eui(self, device_eui: str) -> Device | None:
        result = await self._session.execute(
            select(Device).where(Device.dev_eui == device_eui.lower())
        )
        return result.scalars().first()

    async def get_hive(self, hive_id: int) -> Hive | None:
        return await self._session.get(Hive, hive_id)

    async def get_profile(self, profile_id: int) -> OperationalProfile | None:
        return await self._session.get(OperationalProfile, profile_id)
