from __future__ import annotations

from dataclasses import dataclass

from app.models.models import Device, Hive, OperationalProfile


class OperationalContextResolutionError(LookupError):
    """A business reference required before state evaluation is unavailable."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class ResolvedOperationalContext:
    device: Device
    hive: Hive
    profile: OperationalProfile
