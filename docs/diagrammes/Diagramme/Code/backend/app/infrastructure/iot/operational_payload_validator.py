from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError

from app.infrastructure.iot.adapters.base import AdapterMappingError


def _default_schema_path() -> Path:
    """Resolve the root contract locally and in the Docker image."""
    filename = Path("contracts/iot/ibee-operational-sensor-payload.schema.json")
    candidates = (
        Path(__file__).resolve().parents[4] / filename,
        Path(__file__).resolve().parents[3] / filename,
    )
    return next((candidate for candidate in candidates if candidate.exists()), candidates[0])


_SCHEMA_PATH = _default_schema_path()


class OperationalPayloadValidator:
    """Validates the one supported ESP operational payload contract from Git."""

    def __init__(self, schema_path: Path = _SCHEMA_PATH) -> None:
        try:
            schema = json.loads(schema_path.read_text(encoding="utf-8"))
            self._validator = Draft202012Validator(schema)
        except (OSError, json.JSONDecodeError, SchemaError) as exc:
            raise RuntimeError(f"Invalid local operational payload schema: {schema_path}") from exc

    def validate(self, payload: dict[str, Any]) -> None:
        violations = [
            {
                "field": self._format_path(error.absolute_path),
                "reason": error.message,
                "validator": error.validator,
            }
            for error in self._validator.iter_errors(payload)
        ]
        if violations:
            raise AdapterMappingError(
                "INVALID_OPERATIONAL_PAYLOAD",
                "operational payload does not satisfy the local JSON Schema",
                details={"violations": violations},
            )

    @staticmethod
    def _format_path(path: Any) -> str:
        values = list(path)
        return ".".join(str(value) for value in values) if values else "$"
