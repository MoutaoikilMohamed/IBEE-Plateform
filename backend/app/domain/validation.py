from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class RuleSeverity(StrEnum):
    INFO = "info"
    WARNING = "warning"
    ERROR = "error"


class ValidationDecision(StrEnum):
    ACCEPTED = "accepted"
    SUSPICIOUS = "suspicious"
    REJECTED = "rejected"


class RuleResult(BaseModel):
    """Auditable result returned by one deterministic validation rule."""

    code: str
    severity: RuleSeverity
    passed: bool
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class HistorySnapshot(BaseModel):
    """Last reliable observation available before evaluating a command."""

    observed_at: datetime | None = None
    temperature_c: float | None = None
    humidity_pct: float | None = None
    weight_kg: float | None = None


class ValidationContext(BaseModel):
    hive_id: int
    device_id: int
    evaluated_at: datetime
    history: HistorySnapshot = Field(default_factory=HistorySnapshot)


class ValidationResult(BaseModel):
    """Stable output contract between validation and persistence."""

    decision: ValidationDecision
    rule_results: list[RuleResult]
    score: float = Field(ge=0, le=1)
    ruleset_version: str = "v1"
    ruleset_checksum: str | None = None
