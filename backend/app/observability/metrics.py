from __future__ import annotations

"""Bounded Prometheus metrics collected outside the business decision path."""

from prometheus_client import Counter, Histogram, generate_latest


_SOURCES = {"chirpstack", "ttn", "internal_simulator"}
_ADAPTER_RESULTS = {"valid", "invalid"}
_TRUST_RESULTS = {"new", "duplicate_source", "duplicate_business", "conflict"}
_REJECTION_STAGES = {"contract", "trust", "context", "temporal"}
_TEMPORAL_STATUSES = {"fresh", "stale", "out_of_order", "future"}
_FRESHNESS_STATUSES = {"fresh", "stale", "not_evaluated"}
_ORDER_STATUSES = {"in_order", "out_of_order", "not_evaluated"}
_FUTURE_TIMESTAMP_STATUSES = {"within_tolerance", "future", "not_evaluated"}
_DECISION_STATES = {"NORMAL", "DEGRADED", "WARNING", "CRITICAL"}
_PERSISTENCE_RESULTS = {"success", "failure"}
_PROJECTION_RESULTS = {"success", "failure"}
_SIGNAL_ADMISSIBILITY_RESULTS = {"admissible", "unavailable"}


EVENTS_CONSUMED = Counter(
    "ibee_events_consumed",
    "Operational events received by I-BEE.",
    ("source",),
)
CONTRACT_VALIDATION = Counter(
    "ibee_contract_validation",
    "Operational payload contract validation outcomes.",
    ("result",),
)
ADAPTER_MAPPING = Counter(
    "ibee_adapter_mapping",
    "Source-to-canonical operational mapping outcomes.",
    ("result",),
)
TRUST_CHECK = Counter(
    "ibee_trust_check",
    "Idempotency and trust check outcomes.",
    ("result",),
)
EVENTS_REJECTED = Counter(
    "ibee_events_rejected",
    "Operational events stopped before projection.",
    ("stage",),
)
TEMPORAL_CLASSIFICATION = Counter(
    "ibee_temporal_classification",
    "Temporal validation classifications.",
    ("status",),
)
EVENT_FRESHNESS = Counter(
    "ibee_event_freshness",
    "Freshness assessment based on received_at minus observed_at.",
    ("status",),
)
EVENT_ORDER = Counter(
    "ibee_event_order",
    "Ordering assessment based on boot_id and sequence_number.",
    ("status",),
)
FUTURE_TIMESTAMP = Counter(
    "ibee_future_timestamp",
    "Source timestamp validation against backend reception time.",
    ("status",),
)
SIGNAL_ADMISSIBILITY = Counter(
    "ibee_signal_admissibility",
    "Individual operational signal admissibility outcomes.",
    ("result",),
)
EVENT_AGE_SECONDS = Histogram(
    "ibee_event_age_seconds",
    "Age from observed_at to received_at for accepted source timestamps.",
    buckets=(0.1, 0.5, 1, 2, 5, 10, 30, 60, 300, 900, 3600),
)
TRANSPORT_WAIT_SECONDS = Histogram(
    "ibee_transport_wait_seconds",
    "Wait from broker_enqueued_at to received_at when the source supplies it.",
    buckets=(0.01, 0.1, 0.5, 1, 2, 5, 10, 30, 60, 300),
)
DECISION_DURATION_SECONDS = Histogram(
    "ibee_decision_duration_seconds",
    "Time from backend reception to the operational decision.",
    buckets=(0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1),
)
DECISIONS = Counter(
    "ibee_decisions",
    "Operational decisions produced by the policy service.",
    ("state",),
)
PERSISTENCE = Counter(
    "ibee_persistence",
    "Operational ingestion transaction outcomes.",
    ("result",),
)
SHADOW_PROJECTION = Counter(
    "ibee_shadow_projection",
    "Persisted OperationalTwin projection outcomes.",
    ("result",),
)
SHADOW_PROJECTION_DURATION_SECONDS = Histogram(
    "ibee_shadow_projection_duration_seconds",
    "Time from the operational decision to OperationalTwin projection.",
    buckets=(0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2),
)
PIPELINE_PROCESSING_DURATION_SECONDS = Histogram(
    "ibee_pipeline_processing_duration_seconds",
    "Time from backend reception to persisted OperationalTwin projection.",
    buckets=(0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5),
)
END_TO_END_LATENCY_SECONDS = Histogram(
    "ibee_end_to_end_latency_seconds",
    "Functional latency from source observation to persisted OperationalTwin projection.",
    buckets=(0.01, 0.1, 0.5, 1, 2, 5, 10, 30, 60, 300, 900, 3600),
)


def _bounded(value: str, allowed: set[str], fallback: str = "other") -> str:
    return value if value in allowed else fallback


def record_event_consumed(source: str) -> None:
    EVENTS_CONSUMED.labels(source=_bounded(source, _SOURCES)).inc()


def record_contract_validation(result: str) -> None:
    CONTRACT_VALIDATION.labels(result="valid" if result == "valid" else "invalid").inc()


def record_adapter_mapping(result: str) -> None:
    ADAPTER_MAPPING.labels(result=_bounded(result, _ADAPTER_RESULTS)).inc()


def record_trust_check(result: str) -> None:
    TRUST_CHECK.labels(result=_bounded(result, _TRUST_RESULTS)).inc()


def record_rejection(stage: str) -> None:
    EVENTS_REJECTED.labels(stage=_bounded(stage, _REJECTION_STAGES)).inc()


def record_temporal_classification(status: str) -> None:
    TEMPORAL_CLASSIFICATION.labels(status=_bounded(status, _TEMPORAL_STATUSES)).inc()


def record_event_freshness(status: str) -> None:
    EVENT_FRESHNESS.labels(status=_bounded(status, _FRESHNESS_STATUSES)).inc()


def record_event_order(status: str) -> None:
    EVENT_ORDER.labels(status=_bounded(status, _ORDER_STATUSES)).inc()


def record_future_timestamp(status: str) -> None:
    FUTURE_TIMESTAMP.labels(
        status=_bounded(status, _FUTURE_TIMESTAMP_STATUSES)
    ).inc()


def record_signal_admissibility(result: str) -> None:
    SIGNAL_ADMISSIBILITY.labels(
        result=_bounded(result, _SIGNAL_ADMISSIBILITY_RESULTS)
    ).inc()


def observe_event_age_seconds(seconds: float) -> None:
    if seconds >= 0:
        EVENT_AGE_SECONDS.observe(seconds)


def observe_transport_wait_seconds(seconds: float) -> None:
    if seconds >= 0:
        TRANSPORT_WAIT_SECONDS.observe(seconds)


def observe_decision_duration_seconds(seconds: float) -> None:
    DECISION_DURATION_SECONDS.observe(max(seconds, 0))


def record_decision(state: str) -> None:
    DECISIONS.labels(state=_bounded(state, _DECISION_STATES)).inc()


def record_persistence(result: str) -> None:
    PERSISTENCE.labels(result=_bounded(result, _PERSISTENCE_RESULTS)).inc()


def record_shadow_projection(result: str) -> None:
    SHADOW_PROJECTION.labels(result=_bounded(result, _PROJECTION_RESULTS)).inc()


def observe_shadow_projection_duration_seconds(seconds: float) -> None:
    SHADOW_PROJECTION_DURATION_SECONDS.observe(max(seconds, 0))


def observe_pipeline_processing_duration_seconds(seconds: float) -> None:
    PIPELINE_PROCESSING_DURATION_SECONDS.observe(max(seconds, 0))


def observe_end_to_end_latency_seconds(seconds: float) -> None:
    END_TO_END_LATENCY_SECONDS.observe(max(seconds, 0))


def render_metrics() -> bytes:
    """Return the Prometheus exposition format used by the /metrics endpoint."""
    return generate_latest()
