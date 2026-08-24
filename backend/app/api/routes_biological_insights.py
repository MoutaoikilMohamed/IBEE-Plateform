from __future__ import annotations

"""Read-only biological observation summaries for the I-BEE interface.

This endpoint never changes a hive, a decision, or an operational Twin.  A
configured Groq model may rephrase the observed facts, while the local policy
remains the authority for all displayed severities.
"""

import json
import logging
import time
from asyncio import Lock
from datetime import datetime, timedelta
from statistics import median
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes_hives import _get_hive_or_404
from app.biological_state.command import BiologicalMeasurements, BiologicalObservationCommand
from app.biological_state.policy import (
    BiologicalDecisionPolicy,
    BiologicalDecisionPolicyService,
    policy_from_thresholds,
)
from app.core.thresholds import get_thresholds
from app.core.dependencies import get_current_user, require_hive_access
from app.core.settings import settings
from app.db.engine import get_session
from app.models.models import Device, Measurement


router = APIRouter()
logger = logging.getLogger(__name__)

GROQ_SUMMARY_CACHE_TTL_SECONDS = 60
_groq_summary_cache: dict[tuple[int, str], tuple[float, dict[str, Any] | None, str]] = {}
_groq_summary_cache_lock = Lock()


def _metric(value: float | int | bool | None, unit: str = "") -> str:
    if value is None:
        return "non mesurée"
    if isinstance(value, bool):
        return "ouverte" if value else "fermée"
    return f"{value}{unit}"


def _local_summary(
    measurement: Measurement,
    previous: Measurement | None,
    policy: BiologicalDecisionPolicy | None = None,
) -> dict[str, Any]:
    command = BiologicalObservationCommand(
        device_eui=str(measurement.device_id),
        source="internal_simulator",
        source_event_id=f"measurement-{measurement.id}",
        correlation_id=f"biological-insight-{measurement.id}",
        observed_at=measurement.ts,
        received_at=measurement.ts,
        measurements=BiologicalMeasurements(
            temperature_c=measurement.temperature_c,
            humidity_pct=measurement.humidity_pct,
            weight_kg=measurement.weight_kg,
            battery_v=measurement.battery_v,
            door_open=measurement.door_open,
            sound_level=measurement.sound_level,
        ),
    )
    outcome = BiologicalDecisionPolicyService().evaluate(command, policy)
    decisions = (outcome.temperature, outcome.humidity, outcome.battery, outcome.door, outcome.weight)
    decision_records = [
        {
            "metric": decision.table,
            "state": decision.state.value,
            "severity": decision.severity.name,
            "reasons": list(decision.reason_codes),
        }
        for decision in decisions
    ]
    issues = [item for item in decision_records if item["severity"] != "NORMAL"]
    changes: list[str] = []
    if previous is not None:
        for field, label, unit in (
            ("temperature_c", "Température", " °C"),
            ("humidity_pct", "Humidité", " %"),
            ("weight_kg", "Poids", " kg"),
            ("battery_v", "Batterie", " V"),
        ):
            current_value = getattr(measurement, field)
            previous_value = getattr(previous, field)
            if current_value is not None and previous_value is not None:
                delta = round(current_value - previous_value, 2)
                if delta:
                    changes.append(f"{label} : {delta:+g}{unit} depuis la lecture précédente")

    facts = [
        f"Température {_metric(measurement.temperature_c, ' °C')}",
        f"Humidité {_metric(measurement.humidity_pct, ' %')}",
        f"Poids {_metric(measurement.weight_kg, ' kg')}",
        f"Batterie {_metric(measurement.battery_v, ' V')}",
        f"Porte {_metric(measurement.door_open)}",
        f"Niveau sonore {_metric(measurement.sound_level, ' dB')}",
    ]
    return {
        "policy_version": outcome.policy_version,
        "global_severity": outcome.global_severity.name,
        "decisions": decision_records,
        "issues": issues,
        "changes": changes,
        "facts": facts,
    }


BIOLOGICAL_MEASURES = (
    ("temperature_c", "Température", "°C", "temperature"),
    ("humidity_pct", "Humidité", "%", "humidity"),
    ("weight_kg", "Poids", "kg", "weight"),
    ("battery_v", "Batterie", "V", "battery"),
    ("door_open", "Porte", "", "door"),
    ("sound_level", "Niveau sonore", "dB", None),
)


def _safe_delta(current: Any, previous: Any) -> float | None:
    if isinstance(current, bool) or isinstance(previous, bool):
        return None
    if current is None or previous is None:
        return None
    try:
        return round(float(current) - float(previous), 3)
    except (TypeError, ValueError):
        return None


def _freshness_seconds(observed_at: datetime) -> int:
    now = datetime.now(observed_at.tzinfo) if observed_at.tzinfo else datetime.utcnow()
    return max(0, round((now - observed_at).total_seconds()))


def _period_window(period: str) -> tuple[str, timedelta]:
    periods = {
        "24H": ("Dernières 24 h", timedelta(hours=24)),
        "7J": ("7 derniers jours", timedelta(days=7)),
    }
    return periods.get(period.upper(), periods["24H"])


def _measurement_context(
    measurement: Measurement,
    previous: Measurement | None,
    local: dict[str, Any],
) -> list[dict[str, Any]]:
    decisions = {
        "temperature": next((item for item in local.get("decisions", local["issues"]) if item["metric"] == "temperature"), None),
        "humidity": next((item for item in local.get("decisions", local["issues"]) if item["metric"] == "humidity"), None),
        "weight": next((item for item in local.get("decisions", local["issues"]) if item["metric"] == "weight"), None),
        "battery": next((item for item in local.get("decisions", local["issues"]) if item["metric"] == "battery"), None),
        "door": next((item for item in local.get("decisions", local["issues"]) if item["metric"] == "door"), None),
    }
    measures: list[dict[str, Any]] = []
    for field, label, unit, rule_key in BIOLOGICAL_MEASURES:
        value = getattr(measurement, field)
        prior_value = getattr(previous, field) if previous is not None else None
        decision = decisions.get(rule_key) if rule_key else None
        measures.append({
            "type": field,
            "label": label,
            "value": value,
            "unit": unit,
            "previous_value": prior_value,
            "delta": _safe_delta(value, prior_value),
            "rule_result": {
                "state": decision["state"] if decision else "NORMAL" if value is not None else "NON_DISPONIBLE",
                "severity": decision["severity"] if decision else "NORMAL" if value is not None else "NON_DISPONIBLE",
                "reason_codes": decision["reasons"] if decision else [],
            },
        })
    return measures


def _build_insight_context(
    hive: Any,
    measurement: Measurement,
    previous: Measurement | None,
    retained_records: list[Measurement],
    local: dict[str, Any],
    period: str,
    period_label: str,
) -> dict[str, Any]:
    measures = _measurement_context(measurement, previous, local)
    notable_changes = [
        {
            "type": item["type"],
            "label": item["label"],
            "delta": item["delta"],
            "unit": item["unit"],
        }
        for item in measures
        if item["delta"] not in (None, 0)
    ]
    trends = []
    for field, label, unit, _ in BIOLOGICAL_MEASURES:
        values = [getattr(record, field) for record in retained_records if getattr(record, field) is not None and not isinstance(getattr(record, field), bool)]
        if len(values) >= 2:
            trends.append({
                "type": field,
                "label": label,
                "unit": unit,
                "first_value": values[0],
                "last_value": values[-1],
                "delta": _safe_delta(values[-1], values[0]),
                "number_of_readings": len(values),
            })
    return {
        "hive": {"id": hive.id, "name": hive.name},
        "current_reading": {
            "timestamp": measurement.ts,
            "freshness_seconds": _freshness_seconds(measurement.ts),
        },
        "measurements": measures,
        "period_summary": {
            "period": period,
            "label": period_label,
            "number_of_readings": len(retained_records),
            "notable_changes": notable_changes,
            "trends": trends,
        },
        "retained_findings": local["issues"],
    }


def _decode_json_object(content: str) -> dict[str, Any]:
    cleaned = content.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start:end + 1]
    return json.loads(cleaned)

async def _groq_summary(context: dict[str, Any]) -> tuple[dict[str, Any] | None, str]:
    if not settings.groq_api_key:
        return None, "missing_api_key"
    system_prompt = """Tu reformules uniquement le contexte biologique fourni par I-BEE.
Tu distingues la lecture courante de l'historique. Tu n'inventes jamais de valeur,
de seuil, de niveau, de causalité, de diagnostic apicole ou d'action. Tu ne modifies
jamais la sévérité issue des règles. Quand une information manque, écris qu'elle est
non disponible. Réponds exclusivement en JSON avec les clés situation_actuelle,
evolution_recente, points_a_retenir et limites. points_a_retenir est un tableau de
une à quatre phrases. Les autres clés sont des chaînes courtes en français."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                json={
                    "model": settings.groq_model,
                    "temperature": 0,
                    "max_tokens": 500,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": json.dumps(context, ensure_ascii=False, default=str)},
                    ],
                },
            )
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"].strip()
            content = content.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            payload = json.loads(content)
            required = {"situation_actuelle", "evolution_recente", "points_a_retenir", "limites"}
            if not required.issubset(payload):
                return None, "invalid_response"
            if not all(isinstance(payload[key], str) for key in required - {"points_a_retenir"}):
                return None, "invalid_response"
            if not isinstance(payload["points_a_retenir"], list) or not all(isinstance(item, str) for item in payload["points_a_retenir"]):
                return None, "invalid_response"
            return {key: payload[key] for key in required}, "generated"
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 429:
            logger.warning("Groq biological insight rate limited")
            return None, "rate_limited"
        logger.warning("Groq biological insight unavailable: %s", exc)
        return None, "request_failed"
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        logger.warning("Groq biological insight unavailable: %s", exc)
        return None, "request_failed"


async def _cached_groq_summary(
    hive_id: int,
    period: str,
    context: dict[str, Any],
) -> tuple[dict[str, Any] | None, str]:
    cache_key = (hive_id, period)
    now = time.monotonic()
    cached = _groq_summary_cache.get(cache_key)
    if cached and cached[0] > now:
        return cached[1], cached[2]

    async with _groq_summary_cache_lock:
        now = time.monotonic()
        cached = _groq_summary_cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1], cached[2]

        assisted, assistant_status = await _groq_summary(context)
        _groq_summary_cache[cache_key] = (
            now + GROQ_SUMMARY_CACHE_TTL_SECONDS,
            assisted,
            assistant_status,
        )
        return assisted, assistant_status


BIOLOGICAL_HISTORY_METRICS = {
    "temperature_c": {"label": "Température", "unit": "°C"},
    "humidity_pct": {"label": "Humidité", "unit": "%"},
    "weight_kg": {"label": "Poids", "unit": "kg"},
    "battery_v": {"label": "Batterie", "unit": "V"},
    "sound_level": {"label": "Niveau sonore", "unit": "dB"},
}


def _period_facts(records: list[Measurement], metric: str) -> dict[str, Any]:
    definition = BIOLOGICAL_HISTORY_METRICS[metric]
    values = [float(getattr(record, metric)) for record in records if getattr(record, metric) is not None]
    relevant_variations: list[dict[str, Any]] = []
    retained_gaps: list[dict[str, Any]] = []
    intervals = [
        (records[index].ts - records[index - 1].ts).total_seconds()
        for index in range(1, len(records))
    ]
    baseline = median(intervals) if intervals else 0
    gap_threshold = max(3600, baseline * 2) if baseline else 0

    for index in range(1, len(records)):
        previous = getattr(records[index - 1], metric)
        current = getattr(records[index], metric)
        if previous is not None and current is not None:
            delta = round(float(current) - float(previous), 3)
            if delta:
                relevant_variations.append({
                    "at": records[index].ts,
                    "from": previous,
                    "to": current,
                    "delta": delta,
                })
        interval = (records[index].ts - records[index - 1].ts).total_seconds()
        if gap_threshold and interval > gap_threshold:
            retained_gaps.append({
                "from": records[index - 1].ts,
                "to": records[index].ts,
                "duration_seconds": round(interval),
                "reason": "Aucune observation biologique retenue entre ces deux lectures.",
            })

    notable_points: list[dict[str, Any]] = []
    if values:
        minimum = min(values)
        maximum = max(values)
        for label, value in (("minimum", minimum), ("maximum", maximum)):
            matching = next((item for item in records if getattr(item, metric) == value), None)
            if matching is not None:
                notable_points.append({"kind": label, "at": matching.ts, "value": value})

    return {
        "metric": metric,
        "metric_label": definition["label"],
        "unit": definition["unit"],
        "number_of_readings": len(values),
        "first_value": values[0] if values else None,
        "last_value": values[-1] if values else None,
        "min": min(values) if values else None,
        "max": max(values) if values else None,
        "average": round(sum(values) / len(values), 3) if values else None,
        "relevant_variations": relevant_variations[-8:],
        "notable_points": notable_points,
        "retained_gaps": retained_gaps[-8:],
    }


def _local_period_summary(facts: dict[str, Any]) -> dict[str, str]:
    unit = f" {facts['unit']}" if facts["unit"] else ""
    if not facts["number_of_readings"]:
        return {
            "evolution_generale": "Aucune valeur numérique n'est disponible sur la période sélectionnée.",
            "points_remarquables": "Aucun point remarquable ne peut être calculé.",
            "lecture_actuelle": "La dernière lecture de cette mesure est indisponible.",
            "limites": "La période ne contient pas assez de mesures pour décrire une évolution.",
        }
    delta = facts["last_value"] - facts["first_value"]
    return {
        "evolution_generale": f"La mesure passe de {facts['first_value']}{unit} à {facts['last_value']}{unit} sur {facts['number_of_readings']} lecture(s), soit {delta:+.3g}{unit}.",
        "points_remarquables": f"Minimum observé : {facts['min']}{unit}. Maximum observé : {facts['max']}{unit}.",
        "lecture_actuelle": f"Dernière valeur retenue : {facts['last_value']}{unit}. Moyenne calculée : {facts['average']}{unit}.",
        "limites": f"{len(facts['retained_gaps'])} intervalle(s) sans observation retenue ont été détectés." if facts["retained_gaps"] else "Aucun intervalle significatif sans observation retenue n'a été détecté.",
    }


async def _groq_period_summary(facts: dict[str, Any]) -> tuple[dict[str, str] | None, str]:
    if not settings.groq_api_key:
        return None, "missing_api_key"
    context = {
        key: facts[key]
        for key in ("metric_label", "unit", "number_of_readings", "first_value", "last_value", "min", "max", "average", "relevant_variations", "notable_points", "retained_gaps")
    }
    prompt = (
        "Tu résumes des mesures biologiques d'une ruche sans poser de diagnostic, sans recommandation médicale et sans inventer de seuil. "
        "Réponds uniquement par un objet JSON avec les clés evolution_generale, points_remarquables, lecture_actuelle et limites. "
        "Chaque valeur doit être une phrase courte en français, strictement dérivée des données suivantes : "
        f"{json.dumps(context, ensure_ascii=False, default=str)}"
    )
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                json={
                    "model": settings.groq_model,
                    "temperature": 0.1,
                    "max_tokens": 400,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"].strip()
            content = content.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            payload = json.loads(content)
            required = {"evolution_generale", "points_remarquables", "lecture_actuelle", "limites"}
            if not required.issubset(payload) or not all(isinstance(payload[key], str) for key in required):
                return None, "invalid_response"
            return {key: payload[key] for key in required}, "generated"
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 429:
            logger.warning("Groq biological history summary rate limited")
            return None, "rate_limited"
        logger.warning("Groq biological history summary unavailable: %s", exc)
        return None, "request_failed"
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        logger.warning("Groq biological history summary unavailable: %s", exc)
        return None, "request_failed"


@router.get("/hives/{hive_id}/biological-insight")
async def biological_insight(
    hive_id: int,
    period: str = Query("24H", pattern="^(24H|7J)$"),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
) -> dict[str, Any]:
    hive = await _get_hive_or_404(hive_id, session)
    require_hive_access(current, hive)
    rows = (await session.execute(
        select(Measurement)
        .join(Device, Device.id == Measurement.device_id)
        .where(Device.hive_id == hive_id)
        .order_by(Measurement.id.desc())
        .limit(193)
    )).scalars().all()
    if not rows:
        raise HTTPException(status_code=404, detail="Aucune mesure biologique disponible")

    latest = rows[0]
    previous = rows[1] if len(rows) > 1 else None
    period_label, duration = _period_window(period)
    lower_bound = latest.ts - duration
    retained_records = [record for record in reversed(rows) if record.ts >= lower_bound]
    thresholds = await get_thresholds(session, hive_id)
    version = (
        f"biological-profile-{hive.threshold_profile_id}"
        if hive.threshold_profile_id is not None
        else "biological-default-v1"
    )
    local = _local_summary(latest, previous, policy_from_thresholds(thresholds, version=version))
    context = _build_insight_context(hive, latest, previous, retained_records, local, period, period_label)
    assisted, assistant_status = await _cached_groq_summary(hive_id, period, context)
    return {
        "hive_id": hive_id,
        "observed_at": latest.ts,
        "provider": "groq" if assisted else "local",
        "assistant_status": assistant_status,
        "assisted_summary": assisted,
        "summary": assisted,
        "disclaimer": "Cette synthèse assistée est générée à partir des mesures et historiques fournis par I-BEE. Elle ne constitue pas un diagnostic apicole.",
        **context,
        **local,
    }


@router.get("/hives/{hive_id}/biological-history-summary")
async def biological_history_summary(
    hive_id: int,
    metric: str = Query("temperature_c"),
    start: datetime | None = Query(None),
    end: datetime | None = Query(None),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
) -> dict[str, Any]:
    if metric not in BIOLOGICAL_HISTORY_METRICS:
        raise HTTPException(status_code=422, detail="Mesure biologique non prise en charge")
    hive = await _get_hive_or_404(hive_id, session)
    require_hive_access(current, hive)
    statement = select(Measurement).join(Device, Device.id == Measurement.device_id).where(Device.hive_id == hive_id)
    if start is not None:
        statement = statement.where(Measurement.ts >= start)
    if end is not None:
        statement = statement.where(Measurement.ts <= end)
    records = (await session.execute(statement.order_by(Measurement.ts.asc()))).scalars().all()
    # A gap is meaningful only between retained readings of the selected metric.
    records = [record for record in records if getattr(record, metric, None) is not None]
    facts = _period_facts(records, metric)
    assisted, assistant_status = await _groq_period_summary(facts)
    return {
        "hive_id": hive_id,
        "period": {"start": start, "end": end},
        "provider": "groq" if assisted else "local",
        "assistant_status": assistant_status,
        "summary": assisted or _local_period_summary(facts),
        **facts,
    }
