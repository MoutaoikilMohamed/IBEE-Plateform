from __future__ import annotations

from abc import ABC, abstractmethod

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.contracts import RawIoTEnvelope


class AdapterMappingError(ValueError):
    """Expected mapping failure to persist in the quarantine flow."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class SourceAdapter(ABC):
    """Converts one external source contract into the canonical command."""

    @abstractmethod
    def can_handle(self, envelope: RawIoTEnvelope) -> bool:
        """Return whether this adapter supports the incoming envelope."""

    @abstractmethod
    def to_measurement_command(self, envelope: RawIoTEnvelope) -> MeasurementCommand:
        """Map an external envelope or raise AdapterMappingError."""
