from __future__ import annotations

from collections.abc import Iterable

from app.domain.measurement_command import MeasurementCommand
from app.infrastructure.iot.adapters.base import AdapterMappingError, SourceAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class SourceAdapterRegistry:
    """Selects the single adapter responsible for an incoming IoT envelope."""

    def __init__(self, adapters: Iterable[SourceAdapter]) -> None:
        self._adapters = tuple(adapters)

    def get_adapter(self, envelope: RawIoTEnvelope) -> SourceAdapter:
        matching_adapters = [
            adapter for adapter in self._adapters if adapter.can_handle(envelope)
        ]

        if not matching_adapters:
            raise AdapterMappingError(
                "UNSUPPORTED_SOURCE",
                f"no adapter is registered for source '{envelope.source}'",
            )

        if len(matching_adapters) > 1:
            raise RuntimeError(
                f"multiple adapters are registered for source '{envelope.source}'",
            )

        return matching_adapters[0]

    def to_measurement_command(
        self,
        envelope: RawIoTEnvelope,
    ) -> MeasurementCommand:
        adapter = self.get_adapter(envelope)
        return adapter.to_measurement_command(envelope)
