from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import httpx
from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError

from app.core.settings import settings
from app.infrastructure.iot.adapters.base import AdapterMappingError

SchemaLoader = Callable[[str, str, str], Awaitable[dict[str, Any]]]


class ApicurioContractValidator:
    """Loads a versioned JSON Schema from Apicurio and validates decoded telemetry."""

    def __init__(
        self,
        *,
        enabled: bool | None = None,
        registry_url: str | None = None,
        group_id: str | None = None,
        artifact_id: str | None = None,
        schema_loader: SchemaLoader | None = None,
    ) -> None:
        self._enabled = settings.apicurio_validation_enabled if enabled is None else enabled
        self._registry_url = registry_url or settings.apicurio_registry_url
        self._group_id = group_id or settings.apicurio_group_id
        self._artifact_id = artifact_id or settings.apicurio_contract_artifact_id
        self._schema_loader = schema_loader
        self._cache: dict[str, dict[str, Any]] = {}

    @property
    def enabled(self) -> bool:
        return self._enabled

    async def validate(self, payload: dict[str, Any], contract_version: str) -> None:
        if not self._enabled:
            return

        schema = await self._get_schema(contract_version)
        try:
            validator = Draft202012Validator(schema)
        except SchemaError as exc:
            raise AdapterMappingError(
                "CONTRACT_REGISTRY_INVALID_SCHEMA",
                "Apicurio returned an invalid JSON Schema",
            ) from exc

        violations = [
            {
                "field": self._format_path(error.absolute_path),
                "reason": error.message,
                "validator": error.validator,
            }
            for error in validator.iter_errors(payload)
        ]
        if violations:
            raise AdapterMappingError(
                "CONTRACT_VIOLATION",
                "decoded telemetry does not satisfy the provisioned contract",
                details={
                    "artifact_id": self._artifact_id,
                    "contract_version": contract_version,
                    "violations": violations,
                },
            )

    async def _get_schema(self, contract_version: str) -> dict[str, Any]:
        if contract_version in self._cache:
            return self._cache[contract_version]

        if self._schema_loader is not None:
            schema = await self._schema_loader(
                self._group_id,
                self._artifact_id,
                contract_version,
            )
        else:
            url = (
                f"{self._registry_url}/groups/{self._group_id}/artifacts/"
                f"{self._artifact_id}/versions/{contract_version}/content"
            )
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    response = await client.get(url)
                    response.raise_for_status()
                    schema = response.json()
            except (httpx.HTTPError, ValueError) as exc:
                raise AdapterMappingError(
                    "CONTRACT_REGISTRY_UNAVAILABLE",
                    "unable to retrieve the provisioned contract from Apicurio",
                    details={"artifact_id": self._artifact_id, "contract_version": contract_version},
                ) from exc

        if not isinstance(schema, dict):
            raise AdapterMappingError(
                "CONTRACT_REGISTRY_INVALID_SCHEMA",
                "Apicurio contract content must be a JSON object",
            )
        self._cache[contract_version] = schema
        return schema

    @staticmethod
    def _format_path(path: Any) -> str:
        values = list(path)
        return ".".join(str(value) for value in values) if values else "$"
