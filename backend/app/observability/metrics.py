from __future__ import annotations

"""
Prometheus metrics for I-BEE architectural observability.

Important:
- Metrics observe the existing business pipeline.
- They do NOT participate in business decisions.
- No high-cardinality identifiers are exposed as labels.
- PostgreSQL remains the business source of truth.
"""

from prometheus_client import Counter, Histogram, generate_latest


# ============================================================
# BOUNDED LABEL VALUES
# ============================================================

_SOURCES = {
    "chirpstack",
    "ttn",
    "internal_simulator",
    "other",
}

_ADAPTER_RESULTS = {
    "valid",
    "invalid",
    "other",
}

_CONTEXT_RESULTS = {
    "resolved",
    "unresolved",
    "other",
}

_CONTEXT_REASONS = {
    "none",
    "equipment_unknown",
    "hive_unassigned",
    "hive_inactive",
    "apiary_inactive",
    "profile_unassigned",
    "other",
}

_TRUST_RESULTS = {
    "new",
    "duplicate_source",
    "duplicate_business",
    "conflict",
    "other",
}

_REJECTION_STAGES = {
    "contract",
    "context",
    "trust",
    "temporal",
    "admissibility",
    "other",
}

_TEMPORAL_STATUSES = {
    "fresh",
    "stale",
    "out_of_order",
    "future",
    "other",
}

_FRESHNESS_STATUSES = {
    "fresh",
    "stale",
    "not_evaluated",
    "other",
}

_ORDER_STATUSES = {
    "in_order",
    "out_of_order",
    "not_evaluated",
    "other",
}

_FUTURE_TIMESTAMP_STATUSES = {
    "within_tolerance",
    "future",
    "not_evaluated",
    "other",
}

_DECISION_STATES = {
    "NORMAL",
    "WARNING",
    "CRITICAL",
    "other",
}

_PERSISTENCE_RESULTS = {
    "success",
    "failure",
    "other",
}

_PROJECTION_RESULTS = {
    "success",
    "failure",
    "other",
}

_SIGNAL_ADMISSIBILITY_RESULTS = {
    "exploitable",
    "non_exploitable",
    "other",
}


# ============================================================
# PIPELINE ENTRY
# ============================================================

EVENTS_CONSUMED = Counter(
    "ibee_events_consumed",
    "Operational events received and taken in charge by I-BEE.",
    ("source",),
)


# ============================================================
# CONTRACT / ADAPTATION
# ============================================================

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


# ============================================================
# ORGANIZATIONAL CONTEXT
# ============================================================

CONTEXT_RESOLUTION = Counter(
    "ibee_context_resolution",
    "Organizational context resolution outcomes.",
    ("result", "reason"),
)


# ============================================================
# TRUST / IDEMPOTENCY
# ============================================================

TRUST_CHECK = Counter(
    "ibee_trust_check",
    "Source and business idempotency outcomes.",
    ("result",),
)

EVENTS_REJECTED = Counter(
    "ibee_events_rejected",
    "Operational events stopped before Digital Shadow projection.",
    ("stage",),
)


# ============================================================
# TEMPORAL QUALITY
# ============================================================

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
    "Ordering assessment based on the observation sequence and retained state.",
    ("status",),
)

FUTURE_TIMESTAMP = Counter(
    "ibee_future_timestamp",
    "Source timestamp validation against backend reception time.",
    ("status",),
)

SIGNAL_ADMISSIBILITY = Counter(
    "ibee_signal_admissibility",
    "Operational signal admissibility outcomes.",
    ("result",),
)


# ============================================================
# TEMPORAL / PERFORMANCE HISTOGRAMS
# ============================================================

EVENT_AGE_SECONDS = Histogram(
    "ibee_event_age_seconds",
    "Age from observed_at to received_at for accepted source timestamps.",
    buckets=(
        0.1,
        0.5,
        1,
        2,
        5,
        10,
        30,
        60,
        300,
        900,
        1800,
        3600,
        7200,
        21600,
    ),
)

TRANSPORT_WAIT_SECONDS = Histogram(
    "ibee_transport_wait_seconds",
    "Wait from broker_enqueued_at to received_at when enqueued_at is reliable.",
    buckets=(
        0.01,
        0.05,
        0.1,
        0.5,
        1,
        2,
        5,
        10,
        30,
        60,
        300,
        900,
    ),
)

DECISION_DURATION_SECONDS = Histogram(
    "ibee_decision_duration_seconds",
    "Time from backend reception to operational decision.",
    buckets=(
        0.001,
        0.005,
        0.01,
        0.025,
        0.05,
        0.075,
        0.1,
        0.25,
        0.5,
        1,
        2,
    ),
)


# ============================================================
# DECISION
# ============================================================

DECISIONS = Counter(
    "ibee_decisions",
    "Operational decisions produced by the policy service.",
    ("state",),
)


# ============================================================
# PERSISTENCE
# ============================================================

PERSISTENCE = Counter(
    "ibee_persistence",
    "Operational ingestion transaction outcomes.",
    ("result",),
)


# ============================================================
# DIGITAL SHADOW
# ============================================================

SHADOW_PROJECTION = Counter(
    "ibee_shadow_projection",
    "Persisted Digital Shadow projection outcomes.",
    ("result",),
)

SHADOW_PROJECTION_DURATION_SECONDS = Histogram(
    "ibee_shadow_projection_duration_seconds",
    "Time from operational decision to persisted Digital Shadow projection.",
    buckets=(
        0.001,
        0.005,
        0.01,
        0.025,
        0.05,
        0.075,
        0.1,
        0.25,
        0.5,
        1,
        2,
        5,
    ),
)


# ============================================================
# COMPLETE I-BEE PROCESSING
# ============================================================

PIPELINE_PROCESSING_DURATION_SECONDS = Histogram(
    "ibee_pipeline_processing_duration_seconds",
    "Time from backend reception to persisted Digital Shadow projection.",
    buckets=(
        0.001,
        0.005,
        0.01,
        0.025,
        0.05,
        0.075,
        0.1,
        0.15,
        0.25,
        0.5,
        1,
        2,
        5,
        10,
    ),
)

END_TO_END_LATENCY_SECONDS = Histogram(
    "ibee_end_to_end_latency_seconds",
    "Functional latency from source observation to persisted Digital Shadow projection.",
    buckets=(
        0.01,
        0.1,
        0.5,
        1,
        2,
        5,
        10,
        30,
        60,
        300,
        900,
        1800,
        3600,
        7200,
        21600,
    ),
)


# ============================================================
# HELPERS
# ============================================================

def _bounded(
    value: str,
    allowed: set[str],
    fallback: str = "other",
) -> str:
    """Prevent accidental high/unbounded cardinality."""
    return value if value in allowed else fallback


def _observe_non_negative(
    histogram: Histogram,
    seconds: float,
) -> None:
    """Do not pollute latency histograms with negative durations."""
    if seconds >= 0:
        histogram.observe(seconds)


# ============================================================
# RECORD FUNCTIONS
# ============================================================

def record_event_consumed(source: str) -> None:
    EVENTS_CONSUMED.labels(
        source=_bounded(source, _SOURCES)
    ).inc()


def record_contract_validation(result: str) -> None:
    CONTRACT_VALIDATION.labels(
        result=_bounded(result, _ADAPTER_RESULTS)
    ).inc()


def record_adapter_mapping(result: str) -> None:
    ADAPTER_MAPPING.labels(
        result=_bounded(result, _ADAPTER_RESULTS)
    ).inc()


def record_context_resolution(
    result: str,
    reason: str = "none",
) -> None:
    bounded_result = _bounded(result, _CONTEXT_RESULTS)
    bounded_reason = _bounded(reason, _CONTEXT_REASONS)

    if bounded_result == "resolved":
        bounded_reason = "none"
    elif bounded_reason == "none":
        bounded_reason = "other"

    CONTEXT_RESOLUTION.labels(
        result=bounded_result,
        reason=bounded_reason,
    ).inc()


def record_trust_check(result: str) -> None:
    TRUST_CHECK.labels(
        result=_bounded(result, _TRUST_RESULTS)
    ).inc()


def record_rejection(stage: str) -> None:
    """
    Record this once per event stopped by the qualification pipeline.
    """
    EVENTS_REJECTED.labels(
        stage=_bounded(stage, _REJECTION_STAGES)
    ).inc()


def record_temporal_classification(status: str) -> None:
    TEMPORAL_CLASSIFICATION.labels(
        status=_bounded(status, _TEMPORAL_STATUSES)
    ).inc()


def record_event_freshness(status: str) -> None:
    EVENT_FRESHNESS.labels(
        status=_bounded(status, _FRESHNESS_STATUSES)
    ).inc()


def record_event_order(status: str) -> None:
    EVENT_ORDER.labels(
        status=_bounded(status, _ORDER_STATUSES)
    ).inc()


def record_future_timestamp(status: str) -> None:
    FUTURE_TIMESTAMP.labels(
        status=_bounded(status, _FUTURE_TIMESTAMP_STATUSES)
    ).inc()


def record_signal_admissibility(result: str) -> None:
    aliases = {
        "admissible": "exploitable",
        "available": "exploitable",
        "unavailable": "non_exploitable",
        "invalid": "non_exploitable",
    }
    normalized = aliases.get(result, result)
    SIGNAL_ADMISSIBILITY.labels(
        result=_bounded(normalized, _SIGNAL_ADMISSIBILITY_RESULTS)
    ).inc()


def observe_event_age_seconds(seconds: float) -> None:
    _observe_non_negative(EVENT_AGE_SECONDS, seconds)


def observe_transport_wait_seconds(seconds: float) -> None:
    _observe_non_negative(TRANSPORT_WAIT_SECONDS, seconds)


def observe_decision_duration_seconds(seconds: float) -> None:
    _observe_non_negative(DECISION_DURATION_SECONDS, seconds)


def record_decision(state: str) -> None:
    # Backward compatibility with an earlier state name.
    normalized = "WARNING" if state == "DEGRADED" else state
    DECISIONS.labels(
        state=_bounded(normalized, _DECISION_STATES)
    ).inc()


def record_persistence(result: str) -> None:
    PERSISTENCE.labels(
        result=_bounded(result, _PERSISTENCE_RESULTS)
    ).inc()


def record_shadow_projection(result: str) -> None:
    SHADOW_PROJECTION.labels(
        result=_bounded(result, _PROJECTION_RESULTS)
    ).inc()


def observe_shadow_projection_duration_seconds(seconds: float) -> None:
    _observe_non_negative(SHADOW_PROJECTION_DURATION_SECONDS, seconds)


def observe_pipeline_processing_duration_seconds(seconds: float) -> None:
    _observe_non_negative(PIPELINE_PROCESSING_DURATION_SECONDS, seconds)


def observe_end_to_end_latency_seconds(seconds: float) -> None:
    _observe_non_negative(END_TO_END_LATENCY_SECONDS, seconds)


# ============================================================
# EXPOSITION
# ============================================================

def render_metrics() -> bytes:
    """Prometheus exposition format returned by /metrics."""
    return generate_latest()
