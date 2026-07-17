from __future__ import annotations

from collections.abc import Mapping

from pydantic import BaseModel, ValidationError

from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.source_schemas import (
    ChirpStackUplinkV4,
    MqttMeasurementV1,
    SimulatorMeasurementV1,
)

ContractKey = tuple[str, str | None, str | None]
SourceSchema = type[BaseModel]


DEFAULT_SOURCE_SCHEMAS: dict[ContractKey, SourceSchema] = {
    ("chirpstack", None, None): ChirpStackUplinkV4,
    ("mqtt", None, None): MqttMeasurementV1,
    ("simulator", None, None): SimulatorMeasurementV1,
}


class SourceContractValidator:

    """Validates raw payloads against their source-specific contract."""

    def __init__(
        self,
        schemas: Mapping[ContractKey, SourceSchema] | None = None,
    ) -> None:
        self._schemas = dict(schemas or DEFAULT_SOURCE_SCHEMAS)

    def get_schema(self, envelope: RawIoTEnvelope) -> SourceSchema:
        key = (envelope.source, envelope.event_type, envelope.schema_version)
        schema = self._schemas.get(key)
        if schema is None:
            raise AdapterMappingError(
                "UNSUPPORTED_CONTRACT",
                "no schema is registered for "
                f"source='{envelope.source}', event_type={envelope.event_type!r}, "
                f"schema_version={envelope.schema_version!r}",
            )
        return schema

    def validate(self, envelope: RawIoTEnvelope) -> RawIoTEnvelope:
        schema = self.get_schema(envelope)
        try:

            schema.model_validate(envelope.payload)

        except ValidationError as exc:
            raise AdapterMappingError(
                "INVALID_PAYLOAD_TECHNICAL_STRUCTURE",
                str(exc),
                details={"violations": exc.errors()},
            ) from exc
        return envelope
