from __future__ import annotations

import asyncio

from app.api.routes_observability import metrics
from app.observability.metrics import (
    observe_end_to_end_latency_seconds,
    record_event_consumed,
    record_event_freshness,
    record_event_order,
    record_future_timestamp,
    render_metrics,
)


def test_metrics_bound_unrecognised_sources() -> None:
    record_event_consumed("unexpected-source-with-an-unbounded-identifier")

    payload = render_metrics().decode("utf-8")

    assert 'ibee_events_consumed_total{source="other"}' in payload
    assert "unexpected-source-with-an-unbounded-identifier" not in payload


def test_metrics_endpoint_exposes_prometheus_text() -> None:
    response = asyncio.run(metrics())

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert b"ibee_contract_validation_total" in response.body


def test_temporal_quality_metrics_expose_bounded_labels() -> None:
    record_event_freshness("fresh")
    record_event_order("out_of_order")
    record_future_timestamp("future")
    observe_end_to_end_latency_seconds(1.25)

    payload = render_metrics().decode("utf-8")

    assert 'ibee_event_freshness_total{status="fresh"}' in payload
    assert 'ibee_event_order_total{status="out_of_order"}' in payload
    assert 'ibee_future_timestamp_total{status="future"}' in payload
    assert "ibee_end_to_end_latency_seconds_count" in payload
