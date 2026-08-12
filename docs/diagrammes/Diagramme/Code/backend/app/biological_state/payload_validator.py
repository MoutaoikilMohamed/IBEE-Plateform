from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError

from app.infrastructure.iot.adapters.base import AdapterMappingError


def _default_schema_path() -> Path:
    filename = Path("contracts/iot/ibee-biological-measurement-payload.schema.json")
    candidates = (
        Path(__file__).resolve().parents[3] / filename,
        Path(__file__).resolve().parents[2] / filename,
    )
    return next((candidate for candidate in candidates if candidate.exists()), candidates[0])


class BiologicalPayloadValidator:
    """Validates the decoded biological payload stored in Git."""

    def __init__(self, schema_path: Path | None = None) -> None:
        path = schema_path or _default_schema_path()
        try:
            self._validator = Draft202012Validator(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError, SchemaError) as exc:
            raise RuntimeError(f"Invalid biological payload schema: {path}") from exc

    def validate(self, payload: dict[str, Any]) -> None:
        violations = [
            {
                "field": ".".join(str(value) for value in error.absolute_path) or "$",
                "reason": error.message,
                "validator": error.validator,
            }
            for error in self._validator.iter_errors(payload)
        ]
        if violations:
            raise AdapterMappingError(
                "INVALID_BIOLOGICAL_PAYLOAD",
                "biological payload does not satisfy the local JSON Schema",
                details={"violations": violations},
            )
