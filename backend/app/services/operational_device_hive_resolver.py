from __future__ import annotations

from app.domain.operational_context import (
    OperationalContextResolutionError,
    ResolvedOperationalContext,
)
from app.domain.operational_observation_command import OperationalObservationCommand
from app.infrastructure.iot.operational_context_repository import OperationalContextRepository


_ALLOWED_DEVICE_STATUSES = frozenset({"online", "active", "maintenance"})


class OperationalDeviceHiveResolver:
    """Strictly resolves an authorized device, its active hive, and its policy profile."""

    def __init__(self, repository: OperationalContextRepository) -> None:
        self._repository = repository

    async def resolve(
        self,
        command: OperationalObservationCommand,
        declared_hive_id: int | None = None,
    ) -> ResolvedOperationalContext:
        device = await self._repository.get_device_by_eui(command.device_eui)
        if device is None:
            raise OperationalContextResolutionError(
                "DEVICE_NOT_REGISTERED",
                "The operational device is not registered",
            )

        if device.status.lower() not in _ALLOWED_DEVICE_STATUSES:
            raise OperationalContextResolutionError(
                "DEVICE_NOT_ALLOWED",
                "The operational device is not allowed to emit observations",
            )

        if device.hive_id is None:
            raise OperationalContextResolutionError(
                "DEVICE_NOT_COUPLED_TO_HIVE",
                "The operational device is not coupled to a hive",
            )

        hive = await self._repository.get_hive(device.hive_id)
        if hive is None or hive.deleted_at is not None or not hive.is_active:
            raise OperationalContextResolutionError(
                "HIVE_NOT_OPERATIONAL",
                "The coupled hive is unavailable for operational evaluation",
            )

        if declared_hive_id is not None and declared_hive_id != hive.id:
            raise OperationalContextResolutionError(
                "HIVE_CONFLICT",
                "The hive declared by the source conflicts with the registered device coupling",
            )

        if hive.operational_profile_id is None:
            raise OperationalContextResolutionError(
                "OPERATIONAL_PROFILE_NOT_ATTACHED",
                "The hive has no operational policy profile",
            )

        profile = await self._repository.get_profile(hive.operational_profile_id)
        if profile is None or not profile.is_active:
            raise OperationalContextResolutionError(
                "OPERATIONAL_PROFILE_NOT_AVAILABLE",
                "The hive operational policy profile is unavailable",
            )

        return ResolvedOperationalContext(device=device, hive=hive, profile=profile)
