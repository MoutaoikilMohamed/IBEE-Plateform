from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field


class TwinLifecycleStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    ARCHIVED = "archived"


class TwinConnectivityStatus(StrEnum):
    ONLINE = "online"
    DELAYED = "delayed"
    OFFLINE = "offline"
    UNKNOWN = "unknown"


class TwinHealthStatus(StrEnum):
    NORMAL = "normal"
    WARNING = "warning"
    DEGRADED = "degraded"
    CRITICAL = "critical"
    UNKNOWN = "unknown"


class TwinReliabilityStatus(StrEnum):
    FRESH = "fresh"
    STALE = "stale"
    UNRELIABLE = "unreliable"
    UNKNOWN = "unknown"


class TwinMetricValue(BaseModel):
    metric_name: str
    value: float
    unit: str


class TwinStatePolicyResult(BaseModel):
    health_status: TwinHealthStatus
    connectivity_status: TwinConnectivityStatus
    reason_codes: list[str] = Field(default_factory=list)
    policy_version: str = "twin-policy-v1"
