import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { jsPDF } from "jspdf";
import { getBiologicalHistorySummary, getBiologicalInsight } from "../../api/hives";
import {
  ArrowLeft,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  FileText,
  GitCompareArrows,
  History,
  Lightbulb,
  MessageSquareText,
  SearchCheck,
  Sparkles,
  X,
} from "lucide-react";
import "./smartToolWorkspace.css";

const METRICS = [
  { key: "temperature_c", label: "Température", unit: "°C", tone: "temperature" },
  { key: "humidity_pct", label: "Humidité", unit: "%", tone: "humidity" },
  { key: "weight_kg", label: "Poids", unit: "kg", tone: "weight" },
  { key: "battery_v", label: "Batterie", unit: "V", tone: "battery" },
  { key: "door_open", label: "Porte", unit: "", tone: "door" },
  { key: "sound_level", label: "Niveau sonore", unit: "dB", tone: "sound" },
];

const HISTORY_PERIOD_RANGES = { "1H": 60 * 60 * 1000, "24H": 24 * 60 * 60 * 1000, "7J": 7 * 24 * 60 * 60 * 1000 };

const TOOL_META = {
  summary: { title: "Synthèse biologique", description: "Lecture structurée des observations disponibles", Icon: BrainCircuit },
  explain: { title: "Pourquoi cette lecture ?", description: "Explication factuelle des mesures biologiques", Icon: SearchCheck },
  history: { title: "Historique biologique", description: "Évolution temporelle des observations disponibles", Icon: History },
  compare: { title: "Comparaison ciblée", description: "Lecture actuelle comparée à une observation antérieure", Icon: GitCompareArrows },
  report: { title: "Synthèse exportable", description: "Document de lecture biologique à partager", Icon: ClipboardCheck },
};

function stamp(record) {
  return record?.ts || record?.observed_at || record?.received_at || record?.created_at;
}

function dateLabel(value, withDate = true) {
  if (!value) return "Non disponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Non disponible";
  return new Intl.DateTimeFormat("fr-FR", withDate ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" }).format(parsed);
}

function displayValue(record, metric) {
  const value = record?.[metric.key];
  if (value === null || value === undefined) return "Non mesurée";
  if (metric.key === "door_open") return value ? "Ouverte" : "Fermée";
  return `${value} ${metric.unit}`;
}

function issueMetric(issue) {
  const map = { temperature: "temperature_c", humidity: "humidity_pct", weight: "weight_kg", battery: "battery_v", door: "door_open", sound: "sound_level" };
  return map[String(issue?.metric || "").toLowerCase()] || issue?.metric;
}

const FINDING_LABELS = {
  temperature: "Température",
  humidity: "Humidité",
  battery: "Batterie",
  weight: "Poids",
  sound: "Niveau sonore",
  door: "Porte",
};

function readableFindingLabel(finding) {
  return FINDING_LABELS[String(finding?.metric || "").toLowerCase()]
    || finding?.label
    || "Mesure";
}

function readableFindingState(finding) {
  const value = String(finding?.state || finding?.reason || "").toUpperCase();
  if (value.includes("ATTENTION") || value.includes("WARNING")) return "À surveiller";
  if (value.includes("UNKNOWN") || value.includes("INCONNU")) return "Donnée indisponible";
  if (value.includes("NORMAL") || value.includes("OK")) return "Normal";
  if (value.includes("CRITICAL") || value.includes("URGENT")) return "Urgent";
  return finding?.message || "À surveiller";
}
function severityTone(value) {
  const normalized = String(value || "").toUpperCase();
  if (normalized === "CRITICAL") return "critical";
  if (["WARNING", "DEGRADED"].includes(normalized)) return "warning";
  return "normal";
}

function relativeAge(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "date indisponible";
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (minutes < 2) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.round(minutes / 60)} h`;
}

function metricDelta(current, previous, metric) {
  const now = current?.[metric.key];
  const before = previous?.[metric.key];
  if (typeof now !== "number" || typeof before !== "number") return null;
  return Number((now - before).toFixed(2));
}

function orderedObservations(measurement, history = []) {
  const byStamp = new Map();
  [...history, measurement].filter(Boolean).forEach((item) => {
    const key = `${item?.id || ""}-${stamp(item) || ""}`;
    byStamp.set(key, item);
  });
  return [...byStamp.values()].sort((left, right) => {
    const leftId = Number(left?.id);
    const rightId = Number(right?.id);
    if (Number.isFinite(leftId) && Number.isFinite(rightId) && leftId !== rightId) {
      return leftId - rightId;
    }
    return new Date(stamp(left)) - new Date(stamp(right));
  });
}

function explainMetricLabel(metric) {
  return METRICS.find((item) => item.key === metric)?.label || "Mesure";
}

function resolveAssistedText(insight) {
  const summary = insight?.assisted_summary || insight?.summary;
  if (insight?.provider !== "groq" || !summary) return null;
  if (typeof summary === "string") return summary;
  return [summary.situation_actuelle, summary.evolution_recente, ...(summary.points_a_retenir || [])].filter(Boolean).join(" ");
}

function copyText(text) {
  return navigator.clipboard?.writeText(text);
}

function WorkspaceHeader({ tool, twin, onClose, onReturnToTools, operational = false }) {
  const { Icon, title, description } = TOOL_META[tool];
  return <header className="smart-workspace-header">
    <div className="smart-workspace-title">
      <span><Icon size={21} /></span>
      <div><small>{operational ? "OUTIL DE SUPERVISION OPÉRATIONNELLE" : "OUTIL D'EXPLOITATION BIOLOGIQUE"}</small><h2>{operational && tool === "report" ? "Rapport état de ruche" : title}</h2><p>{twin.hive_name} · {operational && tool === "report" ? "Signaux opérationnels évalués" : description}</p></div>
    </div>
    <div className="smart-workspace-actions">
      <button type="button" className="smart-workspace-return" onClick={onReturnToTools}><ArrowLeft size={17} />Retour aux outils</button>
      <button type="button" className="smart-workspace-close" onClick={onClose} aria-label="Fermer l'outil"><X size={19} /></button>
    </div>
  </header>;
}

function BiologicalMetricCards({ measurement, issues = [] }) {
  return <div className="smart-metric-grid">
    {METRICS.filter((metric) => metric.key !== "battery_v" || measurement?.[metric.key] !== null && measurement?.[metric.key] !== undefined).map((metric) => {
      const issue = issues.find((item) => issueMetric(item) === metric.key);
      const value = measurement?.[metric.key];
      const state = issue?.severity || "NORMAL";
      return <article key={metric.key} className={`smart-metric-card ${metric.tone} ${severityTone(state)}`}>
        <small>{metric.label}</small>
        <strong>{displayValue(measurement, metric)}</strong>
        <span>{issue?.state || (value === null || value === undefined ? "Non mesurée" : "Lecture disponible")}</span>
      </article>;
    })}
  </div>;
}

function insightValue(measure) {
  if (!measure || measure.value === null || measure.value === undefined) return "Non disponible";
  if (measure.type === "door_open") return measure.value ? "Ouverte" : "Fermée";
  return `${Number(measure.value).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${measure.unit ? ` ${measure.unit}` : ""}`;
}

function insightDelta(measure) {
  if (!measure || measure.delta === null || measure.delta === undefined) return "Pas de comparaison";
  const numeric = Number(measure.delta);
  return `${numeric >= 0 ? "+" : ""}${numeric.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${measure.unit ? ` ${measure.unit}` : ""} depuis la lecture précédente`;
}

function freshnessLabel(seconds) {
  if (!Number.isFinite(Number(seconds))) return "Non disponible";
  if (seconds < 60) return "moins d'une minute";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h`;
  return `${Math.round(seconds / 86400)} j`;
}

function finiteMetricValue(record, key) {
  const value = record?.[key];
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function buildSummaryTrend(observations, metric) {
  const series = observations
    .map((observation) => ({ observation, value: finiteMetricValue(observation, metric.key) }))
    .filter((item) => item.value !== null);
  if (!series.length) return { metric, series, first: null, last: null, min: null, max: null, delta: null };
  const values = series.map((item) => item.value);
  return {
    metric,
    series,
    first: values[0],
    last: values.at(-1),
    min: Math.min(...values),
    max: Math.max(...values),
    delta: Number((values.at(-1) - values[0]).toFixed(2)),
  };
}

function SummarySparkline({ trend }) {
  if (trend.series.length < 2) return <span className="smart-trend-no-chart">Historique insuffisant</span>;
  const values = trend.series.map((item) => item.value);
  const min = Math.min(...values);
  const span = Math.max(Math.max(...values) - min, 0.01);
  const points = values.map((value, index) => {
    const x = 6 + (index * 188) / Math.max(values.length - 1, 1);
    const y = 43 - ((value - min) * 33) / span;
    return `${x},${y}`;
  }).join(" ");
  return <svg className="smart-trend-sparkline" viewBox="0 0 200 50" aria-label={`Tendance ${trend.metric.label}`}>
    <path d="M6 44H194" className="smart-trend-baseline" />
    <polyline points={points} className="smart-trend-line" />
    <circle cx={points.split(" ").at(-1).split(",")[0]} cy={points.split(" ").at(-1).split(",")[1]} r="3.8" className="smart-trend-point" />
  </svg>;
}

function SummaryTrendDetail({ trend }) {
  const [activeIndex, setActiveIndex] = useState(trend.series.length - 1);
  if (trend.series.length < 2) {
    return <div className="smart-trend-insufficient">Historique insuffisant pour afficher l'évolution. Dernière observation disponible : {formatMetricValue(trend.last, trend.metric)}.</div>;
  }
  const values = trend.series.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 0.01);
  const coordinates = trend.series.map((point, index) => {
    const x = 42 + (index * 656) / Math.max(trend.series.length - 1, 1);
    const y = 144 - ((point.value - min) * 102) / span;
    return { ...point, x, y };
  });
  const activePoint = coordinates[activeIndex] || coordinates.at(-1);
  return <div className="smart-trend-detail">
    <div className="smart-trend-detail-heading"><div><span className="smart-kicker">{trend.metric.label.toUpperCase()} · PÉRIODE SÉLECTIONNÉE</span><h4>Évolution mesurée</h4></div><b>{formatMetricValue(activePoint?.value, trend.metric)}</b></div>
    <svg viewBox="0 0 740 190" role="img" aria-label={`Courbe détaillée de ${trend.metric.label}`}>
      {[42, 76, 110, 144].map((y) => <line key={y} x1="42" x2="698" y1={y} y2={y} className="smart-trend-grid-line" />)}
      <text x="3" y="45">{max.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</text>
      <text x="3" y="147">{min.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</text>
      <polyline points={coordinates.map(({ x, y }) => `${x},${y}`).join(" ")} className="smart-trend-line" />
      {coordinates.map(({ x, y, observation }, index) => <g key={`${stamp(observation)}-${index}`}>
        <circle cx={x} cy={y} r="10" className="smart-trend-hit-area" onMouseEnter={() => setActiveIndex(index)} onFocus={() => setActiveIndex(index)} tabIndex="0" aria-label={`${formatMetricValue(coordinates[index].value, trend.metric)} le ${dateLabel(stamp(observation))}`} />
        <circle cx={x} cy={y} r={index === activeIndex ? 5.5 : 3.5} className={index === activeIndex ? "smart-trend-detail-point active" : "smart-trend-detail-point"} />
      </g>)}
      {activePoint ? <g className="smart-trend-tooltip" transform={`translate(${Math.max(46, Math.min(activePoint.x - 70, 596))}, ${Math.max(5, activePoint.y - 48)})`}>
        <rect width="144" height="36" rx="6" />
        <text x="10" y="15">{formatMetricValue(activePoint.value, trend.metric)}</text>
        <text x="10" y="29">{dateLabel(stamp(activePoint.observation))}</text>
      </g> : null}
    </svg>
    <div className="smart-trend-axis"><span>{dateLabel(stamp(trend.series[0].observation))}</span><span>{dateLabel(stamp(trend.series.at(-1).observation))}</span></div>
    <div className="smart-trend-stat-grid"><span><small>INITIALE</small>{formatMetricValue(trend.first, trend.metric)}</span><span><small>FINALE</small>{formatMetricValue(trend.last, trend.metric)}</span><span><small>MINIMUM</small>{formatMetricValue(trend.min, trend.metric)}</span><span><small>MAXIMUM</small>{formatMetricValue(trend.max, trend.metric)}</span></div>
  </div>;
}

function DoorStateTimeline({ observations }) {
  const series = observations.filter((item) => typeof item?.door_open === "boolean");
  if (series.length < 2) return <div className="smart-door-insufficient">Historique insuffisant pour représenter les changements de porte.</div>;
  return <div className="smart-door-timeline">{series.slice(-5).map((item, index) => <div key={`${stamp(item)}-${index}`} className={item.door_open ? "open" : "closed"}><i /><b>{item.door_open ? "Ouverte" : "Fermee"}</b><span>{dateLabel(stamp(item), false)}</span></div>)}</div>;
}

function SmartSummaryView({ biological, twin, refreshToken }) {
  const [copied, setCopied] = useState(false);
  const [period, setPeriod] = useState("24H");
  const [insight, setInsight] = useState(biological.insight);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [expandedMetric, setExpandedMetric] = useState(null);

  useEffect(() => {
    let active = true;
    if (period === "24H" && biological.insight && refreshToken === 0) {
      setInsight(biological.insight);
      setUnavailable(biological.insight.provider !== "groq");
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    getBiologicalInsight(twin.hive_id, { period })
      .then((payload) => {
        if (!active) return;
        setInsight(payload);
        setUnavailable(payload?.provider !== "groq");
      })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [twin.hive_id, period, biological.insight, biological.measurement?.id, refreshToken]);

  const measures = insight?.measurements || [];
  const findings = insight?.retained_findings || insight?.issues || [];
  const assisted = insight?.assisted_summary || insight?.summary;
  const assistedSummary = assisted && typeof assisted === "object" ? assisted : null;
  const current = insight?.current_reading;
  const chronologicalReadings = useMemo(
    () => orderedObservations(biological.measurement, biological.history),
    [biological.measurement, biological.history],
  );
  const latestReading = biological.measurement || chronologicalReadings.at(-1);
  const latestTime = new Date(stamp(latestReading)).getTime();
  const periodMs = period === "7J" ? HISTORY_PERIOD_RANGES["7J"] : HISTORY_PERIOD_RANGES["24H"];
  const periodReadings = useMemo(() => {
    if (!Number.isFinite(latestTime)) return chronologicalReadings;
    const retained = chronologicalReadings.filter((item) => {
      const time = new Date(stamp(item)).getTime();
      return Number.isFinite(time) && time >= latestTime - periodMs;
    });
    return retained.length ? retained : chronologicalReadings;
  }, [chronologicalReadings, latestTime, periodMs]);
  const trendMetrics = METRICS.filter((metric) => ["temperature_c", "humidity_pct", "battery_v", "weight_kg"].includes(metric.key));
  const trends = useMemo(() => trendMetrics.map((metric) => buildSummaryTrend(periodReadings, metric)), [periodReadings]);
  const expandedTrend = trends.find((trend) => trend.metric.key === expandedMetric);
  const chartTrends = trends.filter((trend) => trend.series.length > 0);
  const assistantStatus = insight?.assistant_status;
  const assistantMessage = assistantStatus === "missing_api_key"
    ? "Synthèse IA indisponible · configurez GROQ_API_KEY côté backend."
    : assistantStatus === "rate_limited"
      ? "Groq limite temporairement les demandes. Les mesures restent disponibles ; la synthèse sera réessayée plus tard."
    : assistantStatus === "request_failed"
      ? "La demande vers Groq n'a pas abouti. Vérifiez la clé, le réseau et les journaux du backend, puis actualisez."
      : assistantStatus === "invalid_response"
        ? "Groq a répondu dans un format non exploitable. La synthèse locale reste affichée."
        : "La synthèse assistée est momentanément indisponible. Les mesures et données calculées restent consultables.";
  const text = [
    `Synthèse biologique / ${insight?.hive?.name || twin.hive_name} / ${insight?.period_summary?.label || "Dernières 24 h"}`,
    `Lecture: ${dateLabel(current?.timestamp || stamp(latestReading))}`,
    ...measures.map((measure) => `${measure.label}: ${insightValue(measure)}${measure.delta === null || measure.delta === undefined ? "" : ` (${insightDelta(measure)})`}`),
    assistedSummary?.situation_actuelle || "",
    assistedSummary?.evolution_recente || "",
    ...(assistedSummary?.points_a_retenir || []),
  ].filter(Boolean).join("\n");

  const handleCopy = async () => {
    try { await copyText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  };

  return <div className="smart-workspace-body">
    <section className="smart-summary-topbar">
      <div><span className="smart-kicker">SYNTHESE BIOLOGIQUE</span><h3>{insight?.hive?.name || twin.hive_name} <span>/</span> {insight?.period_summary?.label || "Dernières 24 h"}</h3></div>
      <div className="smart-summary-actions"><span><Sparkles size={15} />Synthèse assistée</span><div className="smart-period-switch" aria-label="Période de synthèse"><button type="button" className={period === "24H" ? "active" : ""} onClick={() => setPeriod("24H")}>24 h</button><button type="button" className={period === "7J" ? "active" : ""} onClick={() => setPeriod("7J")}>7 j</button></div></div>
    </section>
    <section className="smart-summary-situation">
      <div><span className="smart-kicker">SITUATION DE LA LECTURE</span><h3>{insight?.global_severity || "NON DISPONIBLE"}</h3><p>Dernière lecture {dateLabel(current?.timestamp || stamp(latestReading))} · Fraîcheur {freshnessLabel(current?.freshness_seconds)} · {measures.filter((item) => item.value !== null && item.value !== undefined).length} mesure(s) disponible(s)</p></div>
      <div className="smart-inline-actions"><button type="button" onClick={handleCopy}><Copy size={16} />{copied ? "Copiée" : "Copier"}</button></div>
    </section>
    <section className="smart-summary-metrics" aria-label="Mesures principales">
      {trends.map((trend) => {
        const metric = trend.metric;
        const issue = findings.find((finding) => issueMetric(finding) === metric.key);
        const tone = severityTone(issue?.severity);
        const delta = trend.last !== null && trend.first !== null ? Number(trend.last) - Number(trend.first) : null;
        return <article key={metric.key} className={`smart-summary-metric ${tone}`}>
          <div className="smart-summary-metric-heading"><span>{metric.label}</span><i>{metric.unit}</i></div>
          <strong>{formatMetricValue(trend.last, metric)}</strong>
          <small>{delta === null ? "Lecture unique" : `${delta >= 0 ? "+" : ""}${delta.toFixed(2)} ${metric.unit} sur la période`}</small>
          <b>{readableFindingState(issue || {})}</b>
        </article>;
      })}
    </section>
    <section className="smart-summary-trends">
      <div><span className="smart-kicker">ÉVOLUTION MESURÉE</span><h3>Repères sur la période</h3></div>
      <div className="smart-summary-trend-grid">{chartTrends.map((trend) => <article key={trend.metric.key} className={expandedMetric === trend.metric.key ? "is-expanded" : ""}><div><b>{trend.metric.label}</b><span>{formatMetricValue(trend.first, trend.metric)} → {formatMetricValue(trend.last, trend.metric)}</span><small>Min {formatMetricValue(trend.min, trend.metric)} · Max {formatMetricValue(trend.max, trend.metric)}</small></div><SummarySparkline trend={trend} /><button type="button" onClick={() => setExpandedMetric(expandedMetric === trend.metric.key ? null : trend.metric.key)}>{expandedMetric === trend.metric.key ? "Réduire" : "Voir l'évolution"}</button></article>)}</div>
      {expandedTrend ? <SummaryTrendDetail trend={expandedTrend} /> : null}
      <div className="smart-door-summary"><div><span className="smart-kicker">PORTE · ÉTAT DISCRET</span><b>Historique des changements d’état</b></div><DoorStateTimeline observations={periodReadings} /></div>
    </section>
    <section className="smart-assistant-section">
      {unavailable ? <div className="smart-assistant-fallback"><b>Assistant biologique : {assistantStatus === "missing_api_key" ? "configuration requise" : "mode local"}</b><span>{assistantMessage}</span></div> : null}
      {assistedSummary ? <section className="smart-assisted-summary">
        <div className="smart-assisted-heading"><Lightbulb size={20} /><div><span className="smart-kicker">SYNTHESE ASSISTEE FACULTATIVE</span><h3>Faits reformulés par l'assistant</h3></div><span>Groq</span></div>
        <div className="smart-assisted-grid"><article><small>SITUATION ACTUELLE</small><p>{assistedSummary.situation_actuelle}</p></article><article><small>EVOLUTION RECENTE</small><p>{assistedSummary.evolution_recente}</p></article><article><small>POINTS A RETENIR</small><ul>{(assistedSummary.points_a_retenir || []).map((item) => <li key={item}>{item}</li>)}</ul></article><article><small>ELEMENTS NON DISPONIBLES / LIMITES</small><p>{assistedSummary.limites}</p></article></div>
      </section> : null}
    </section>
  </div>;
}

function ExplanationTrendChart({ observations, metricKey, onSelect }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const metric = METRICS.find((item) => item.key === metricKey) || METRICS[0];
  const points = observations.filter((item) => Number.isFinite(Number(item?.[metric.key])));
  const values = points.map((item) => Number(item[metric.key]));

  if (points.length < 2) {
    return <div className="smart-chart-empty">Deux lectures sont nécessaires pour afficher l'évolution de {metric.label.toLowerCase()}.</div>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coordinates = points.map((item, index) => {
    const x = 48 + (index * 664) / Math.max(points.length - 1, 1);
    const y = 184 - ((Number(item[metric.key]) - min) * 132) / span;
    return { item, index, x, y, value: Number(item[metric.key]) };
  });
  const selected = hoveredIndex === null ? null : coordinates[hoveredIndex];
  const previous = coordinates.at(-2);
  const current = coordinates.at(-1);

  return <section className="smart-explain-chart" aria-label={`Évolution de ${metric.label}`}>
    <div className="smart-chart-headline">
      <div><span className="smart-kicker">EVOLUTION MESUREE</span><h3>{metric.label}</h3><p>Survolez un point pour lire la date, la valeur et l'écart réel.</p></div>
      <div className="smart-chart-legend"><span><i className="previous" />Lecture précédente</span><span><i className="current" />Lecture courante</span></div>
    </div>
    <div className="smart-chart-canvas">
      <svg viewBox="0 0 760 226" role="img" aria-label={`Courbe de ${metric.label}`}>
        {[52, 96, 140, 184].map((y) => <line key={y} x1="48" y1={y} x2="712" y2={y} className="smart-explain-grid" />)}
        <text x="5" y="55">{max.toFixed(1)}</text>
        <text x="5" y="187">{min.toFixed(1)}</text>
        <polyline className="smart-explain-line" points={coordinates.map(({ x, y }) => `${x},${y}`).join(" ")} />
        {coordinates.map(({ item, index, x, y }) => <circle
          key={`${stamp(item)}-${index}`}
          className={`smart-explain-point ${index === coordinates.length - 1 ? "is-current" : ""} ${index === coordinates.length - 2 ? "is-previous" : ""}`}
          cx={x}
          cy={y}
          r={index >= coordinates.length - 2 ? 7 : 5}
          onMouseEnter={() => setHoveredIndex(index)}
          onMouseLeave={() => setHoveredIndex(null)}
          onClick={() => onSelect?.(item, metric.key)}
        />)}
      </svg>
      {selected ? <div className="smart-chart-tooltip" style={{ left: `${(selected.x / 760) * 100}%`, top: `${(selected.y / 226) * 100}%` }}>
        <b>{dateLabel(stamp(selected.item))}</b><span>{selected.value} {metric.unit}</span>
        <em>{previous && selected.index > 0 ? `${selected.value - Number(points[selected.index - 1][metric.key]) >= 0 ? "+" : ""}${(selected.value - Number(points[selected.index - 1][metric.key])).toFixed(2)} ${metric.unit}` : "Lecture de référence"}</em>
      </div> : null}
    </div>
    <div className="smart-chart-axis"><span>{dateLabel(stamp(points[0]), false)}</span><span>{dateLabel(stamp(points.at(-1)), false)}</span></div>
    <div className="smart-chart-markers">
      <article><small>PRECEDENTE</small><b>{previous.value} {metric.unit}</b><span>{dateLabel(stamp(previous.item))}</span></article>
      <article><small>COURANTE</small><b>{current.value} {metric.unit}</b><span>{dateLabel(stamp(current.item))}</span></article>
    </div>
  </section>;
}

function StateExplanationView({ biological, onSelectHistory }) {
  const measurement = biological.measurement;
  const issues = biological.insight?.issues || [];
  const history = useMemo(() => orderedObservations(measurement, biological.history), [measurement, biological.history]);
  const defaultMetric = issueMetric(issues[0]) || "temperature_c";
  const [metricKey, setMetricKey] = useState(METRICS.some((item) => item.key === defaultMetric) && defaultMetric !== "door_open" ? defaultMetric : "temperature_c");
  const current = measurement || history.at(-1);
  const previous = history.at(-2);
  const currentMetric = METRICS.find((item) => item.key === metricKey) || METRICS[0];
  const delta = metricDelta(current, previous, currentMetric);
  const availableCount = METRICS.filter((metric) => current?.[metric.key] !== null && current?.[metric.key] !== undefined).length;
  const severity = biological.insight?.global_severity || (issues.length ? "A SUIVRE" : "NORMAL");
  const assistedText = resolveAssistedText(biological.insight);
  const conclusion = assistedText || (issues.length
    ? "Des écarts sont présents dans la dernière lecture."
    : "Aucun écart prioritaire n'est retenu par la politique locale.");

  return <div className="smart-workspace-body smart-explain-layout">
    <section className={`smart-explain-conclusion ${issues.length ? "has-gap" : "is-conform"}`}>
      <div><span className="smart-kicker">{issues.length ? "ECART RETENU" : "LECTURE CONFORME"}</span><h3>{conclusion}</h3><p>Dernière lecture {dateLabel(stamp(current))} · {relativeAge(stamp(current))} · {availableCount} mesure(s) disponibles.</p></div>
      <b className={`smart-severity ${severityTone(severity)}`}>{severity}</b>
    </section>

    <section className="smart-explain-controls" aria-label="Mesure expliquée">
      <div><span className="smart-kicker">MESURE EXPLIQUEE</span><h3>Comparer une mesure dans le temps</h3></div>
      <div className="smart-metric-tabs" role="tablist">{METRICS.filter((metric) => metric.key !== "door_open").map((metric) => <button type="button" role="tab" aria-selected={metricKey === metric.key} key={metric.key} className={metricKey === metric.key ? "active" : ""} onClick={() => setMetricKey(metric.key)}>{metric.label}</button>)}</div>
    </section>

    <ExplanationTrendChart observations={history} metricKey={metricKey} onSelect={onSelectHistory} />

    <section className="smart-fact-grid">
      <article><small>VALEUR COURANTE</small><b>{displayValue(current, currentMetric)}</b><span>{dateLabel(stamp(current))}</span></article>
      <article><small>VALEUR PRECEDENTE</small><b>{previous ? displayValue(previous, currentMetric) : "Non disponible"}</b><span>{previous ? dateLabel(stamp(previous)) : "Pas de lecture antérieure"}</span></article>
      <article><small>VARIATION</small><b>{delta === null ? "Non calculable" : `${delta > 0 ? "+" : ""}${delta} ${currentMetric.unit}`}</b><span>{delta === null ? "Deux valeurs numériques requises" : "Calculée entre les deux lectures"}</span></article>
      <article><small>FRAICHEUR</small><b>{relativeAge(stamp(current))}</b><span>{history.length} lecture(s) dans l'historique</span></article>
    </section>

    <section className="smart-reason-section">
      <div className="smart-reason-title"><SearchCheck size={20} /><div><span className="smart-kicker">POURQUOI CETTE CONCLUSION ?</span><h3>Résultats fournis par les contrôles biologiques</h3></div></div>
      <div className="smart-reason-list">
        {issues.length ? issues.map((issue) => <article key={`${issue.metric}-${issue.state}`} className={severityTone(issue.severity)}><i /><div><small>{explainMetricLabel(issueMetric(issue))}</small><b>{issue.state}</b><p>{issue.reasons?.length ? issue.reasons.join(" · ") : "Résultat retourné sans détail de règle."}</p></div><strong>{issue.severity}</strong></article>) : <article className="normal"><i /><div><small>Contrôle biologique</small><b>Aucun écart prioritaire</b><p>La politique {biological.insight?.policy_version || "active"} n'a retenu aucune mesure non normale dans cette lecture.</p></div><strong>NORMAL</strong></article>}
      </div>
    </section>

    <section className="smart-assistant-section">
      <div className="smart-assistant-heading"><MessageSquareText size={20} /><div><span className="smart-kicker">EXPLICATION ASSISTEE</span><h3>Reformulation des faits disponibles</h3></div><span className="smart-assistant-provider">{biological.insight?.provider === "groq" ? "Groq" : "Locale"}</span></div>
      {assistedText ? <div className="smart-assistant-content"><article><b>Ce qui est observé</b><p>{assistedText}</p></article><article><b>Ce qu'il faut retenir</b><p>La classification visible reste celle fournie par les règles I-BEE. Cette reformulation ne modifie aucune mesure.</p></article></div> : <div className="smart-assistant-fallback">L'explication assistée est indisponible. Les données factuelles restent consultables.</div>}
    </section>

    <section className="smart-explain-timeline"><div><span className="smart-kicker">CHRONOLOGIE RECENTE</span><h3>Dernières observations reçues</h3></div><div className="smart-mini-timeline">{history.slice(-6).map((item, index) => <button type="button" key={`${stamp(item)}-${index}`} onClick={() => onSelectHistory?.(item, metricKey)}><i /><b>{dateLabel(stamp(item))}</b><span>{displayValue(item, currentMetric)}</span></button>)}</div></section>

    <details className="smart-technical-details"><summary><ChevronDown size={17} />Données techniques de lecture</summary><div><span>Horodatage : <b>{stamp(current) || "Non disponible"}</b></span><span>Politique : <b>{biological.insight?.policy_version || "Non disponible"}</b></span><span>Source de synthèse : <b>{biological.insight?.provider || "Calcul I-BEE"}</b></span></div></details>
  </div>;
}

function formatMetricValue(value, metric) {
  if (value === null || value === undefined || value === "") return "Non disponible";
  if (metric.key === "door_open") return value ? "Ouverte" : "Fermée";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${numeric.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${metric.unit}` : String(value);
}

function pointDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(parsed);
}

function BiologicalHistoryChart({ points, metric, activeIndex, onSelect }) {
  const valid = points
    .map((record, index) => ({ record, index, value: Number(record?.[metric.key]), timestamp: new Date(stamp(record)).getTime() }))
    .filter((point) => Number.isFinite(point.value) && Number.isFinite(point.timestamp));
  if (!valid.length) return <div className="smart-history-chart-empty">Aucune valeur numérique disponible pour cette mesure et cette période.</div>;
  const min = Math.min(...valid.map((point) => point.value));
  const max = Math.max(...valid.map((point) => point.value));
  const valueSpread = max - min || Math.max(Math.abs(max) * 0.08, 1);
  const timeMin = valid[0].timestamp;
  const timeMax = valid.at(-1).timestamp;
  const timeSpread = timeMax - timeMin || 1;
  const chart = { width: 860, height: 270, left: 58, right: 22, top: 22, bottom: 46 };
  const x = (point) => chart.left + ((point.timestamp - timeMin) / timeSpread) * (chart.width - chart.left - chart.right);
  const y = (point) => chart.top + (1 - ((point.value - min) / valueSpread)) * (chart.height - chart.top - chart.bottom);
  const polyline = valid.map((point) => `${x(point)},${y(point)}`).join(" ");
  const active = valid.find((point) => point.index === activeIndex) || valid.at(-1);

  return <section className="smart-history-chart" aria-label={`Evolution de ${metric.label}`}>
    <header><div><span className="smart-kicker">COURBE TEMPORELLE</span><h3>{metric.label}</h3></div><b>{formatMetricValue(active.value, metric)}</b></header>
    <svg viewBox={`0 0 ${chart.width} ${chart.height}`} role="img">
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const value = max - ratio * valueSpread;
        const lineY = chart.top + ratio * (chart.height - chart.top - chart.bottom);
        return <g key={ratio}><line x1={chart.left} x2={chart.width - chart.right} y1={lineY} y2={lineY} className="smart-history-grid" /><text x="4" y={lineY + 4}>{value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</text></g>;
      })}
      <polyline className="smart-history-line" points={polyline} />
      {valid.map((point) => <g key={`${point.timestamp}-${point.index}`} className={`smart-history-point${point.index === active.index ? " active" : ""}`} onClick={() => onSelect(point.index)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelect(point.index); }} tabIndex="0" role="button" aria-label={`${pointDate(point.timestamp)} : ${formatMetricValue(point.value, metric)}`}><circle cx={x(point)} cy={y(point)} r={point.index === active.index ? 6.5 : 4} /><title>{`${pointDate(point.timestamp)} - ${formatMetricValue(point.value, metric)}`}</title></g>)}
      <line className="smart-history-active-line" x1={x(active)} x2={x(active)} y1={chart.top} y2={chart.height - chart.bottom} />
      <text x={chart.left} y={chart.height - 15}>{pointDate(timeMin)}</text><text textAnchor="end" x={chart.width - chart.right} y={chart.height - 15}>{pointDate(timeMax)}</text>
    </svg>
    <div className="smart-history-tooltip"><b>{pointDate(active.timestamp)}</b><span>{formatMetricValue(active.value, metric)}</span>{active.index > 0 && Number.isFinite(Number(points[active.index - 1]?.[metric.key])) ? <em>Écart précédent : {metricDelta(points[active.index], points[active.index - 1], metric) > 0 ? "+" : ""}{metricDelta(points[active.index], points[active.index - 1], metric)} {metric.unit}</em> : null}</div>
  </section>;
}

function PeriodSummary({ summary, loading }) {
  if (loading) return <section className="smart-period-summary smart-period-summary-loading"><span /><span /><span /><span /></section>;
  if (!summary) return null;
  const labels = [["Évolution générale", summary.evolution_generale], ["Points remarquables", summary.points_remarquables], ["Lecture actuelle", summary.lecture_actuelle], ["Limites", summary.limites]];
  const assistantLabel = summary.provider === "groq"
    ? "Synthèse Groq"
    : summary.assistant_status === "missing_api_key"
      ? "Groq non configuré"
      : summary.assistant_status === "request_failed"
        ? "Groq indisponible"
        : "Calcul local";
  return <section className="smart-period-summary"><header><div><BrainCircuit size={19} /><div><span className="smart-kicker">RÉSUMER CETTE PÉRIODE</span><h3>Synthèse factuelle</h3></div></div><span>{assistantLabel}</span></header><div>{labels.map(([label, text]) => <article key={label}><b>{label}</b><p>{text}</p></article>)}</div></section>;
}

function SmartHistoryView({ twin, biological, onSelectHistory }) {
  const [period, setPeriod] = useState("24H");
  const [metricKey, setMetricKey] = useState("temperature_c");
  const [customRange, setCustomRange] = useState({ start: "", end: "" });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [periodSummary, setPeriodSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const history = useMemo(() => [...(biological.history || [])].sort((a, b) => new Date(stamp(a)) - new Date(stamp(b))), [biological.history]);
  const metric = METRICS.find((item) => item.key === metricKey) || METRICS[0];
  const referenceTime = history.length ? new Date(stamp(history.at(-1))).getTime() : 0;
  const displayed = useMemo(() => history.filter((item) => {
    const timestamp = new Date(stamp(item)).getTime();
    if (!Number.isFinite(timestamp)) return false;
    if (period === "CUSTOM") {
      const start = customRange.start ? new Date(customRange.start).getTime() : -Infinity;
      const end = customRange.end ? new Date(customRange.end).getTime() : Infinity;
      return timestamp >= start && timestamp <= end;
    }
    return timestamp >= referenceTime - (HISTORY_PERIOD_RANGES[period] || HISTORY_PERIOD_RANGES["24H"]);
  }), [customRange.end, customRange.start, history, period, referenceTime]);
  const selectedIndex = activeIndex >= 0 && displayed[activeIndex] ? activeIndex : Math.max(displayed.length - 1, 0);
  const selected = displayed[selectedIndex];
  const values = displayed.map((item) => Number(item?.[metric.key])).filter(Number.isFinite);
  const stats = values.length ? { min: Math.min(...values), max: Math.max(...values), average: values.reduce((sum, value) => sum + value, 0) / values.length } : null;
  const retainedGaps = periodSummary?.retained_gaps || [];

  useEffect(() => {
    let active = true;
    const params = { metric: metricKey };
    if (period === "CUSTOM") {
      if (customRange.start) params.start = new Date(customRange.start).toISOString();
      if (customRange.end) params.end = new Date(customRange.end).toISOString();
    } else if (displayed.length) {
      params.start = stamp(displayed[0]);
      params.end = stamp(displayed.at(-1));
    }
    Promise.resolve().then(() => {
      if (active) setSummaryLoading(true);
      return getBiologicalHistorySummary(twin.hive_id, params);
    }).then((result) => {
      if (active) setPeriodSummary(result);
    }).catch(() => {
      if (active) setPeriodSummary(null);
    }).finally(() => { if (active) setSummaryLoading(false); });
    return () => { active = false; };
  }, [customRange.end, customRange.start, displayed, metricKey, period, twin.hive_id]);

  const choosePoint = (index) => {
    setActiveIndex(index);
    if (displayed[index]) onSelectHistory?.(displayed[index], metricKey);
  };

  return <div className="smart-workspace-body smart-history-layout">
    <section className="smart-history-controls"><div><span className="smart-kicker">CHRONOLOGIE BIOLOGIQUE</span><h3>{displayed.length} lecture(s) retenue(s)</h3><p>Sélectionnez une lecture pour synchroniser la scène et le replay au même instant.</p></div><div className="smart-history-control-actions"><div className="smart-segmented" role="group" aria-label="Période de l'historique">{["1H", "24H", "7J", "CUSTOM"].map((item) => <button type="button" key={item} className={item === period ? "active" : ""} onClick={() => { setPeriod(item); setActiveIndex(-1); }}>{item === "CUSTOM" ? "Personnalisée" : item}</button>)}</div><div className="smart-metric-tabs" role="tablist">{METRICS.filter((item) => item.key !== "door_open").map((item) => <button type="button" key={item.key} className={metricKey === item.key ? "active" : ""} onClick={() => { setMetricKey(item.key); setActiveIndex(-1); }}>{item.label}</button>)}</div></div></section>
    {period === "CUSTOM" ? <section className="smart-history-custom-range"><label>Du<input type="datetime-local" value={customRange.start} max={customRange.end || undefined} onChange={(event) => { setActiveIndex(-1); setCustomRange((current) => ({ ...current, start: event.target.value })); }} /></label><label>Au<input type="datetime-local" value={customRange.end} min={customRange.start || undefined} onChange={(event) => { setActiveIndex(-1); setCustomRange((current) => ({ ...current, end: event.target.value })); }} /></label></section> : null}
    <div className="smart-history-stat-grid">{[["Minimum", stats?.min], ["Maximum", stats?.max], ["Moyenne", stats?.average], ["Dernière", selected?.[metric.key]]].map(([label, value]) => <article key={label}><span>{label}</span><b>{formatMetricValue(value, metric)}</b></article>)}</div>
    <BiologicalHistoryChart points={displayed} metric={metric} activeIndex={selectedIndex} onSelect={choosePoint} />
    <PeriodSummary summary={periodSummary ? { ...periodSummary.summary, provider: periodSummary.provider, assistant_status: periodSummary.assistant_status } : null} loading={summaryLoading} />
    <section className="smart-history-timeline" aria-label="Chronologie détaillée"><header><div><History size={19} /><div><span className="smart-kicker">CHRONOLOGIE VERTICALE</span><h3>Valeurs et variations retenues</h3></div></div><span>{retainedGaps.length ? `${retainedGaps.length} trou(s) retenu(s)` : "Continuité disponible"}</span></header><div>{displayed.slice().reverse().map((item, reverseIndex) => { const index = displayed.length - reverseIndex - 1; const previous = displayed[index - 1]; const delta = previous ? metricDelta(item, previous, metric) : null; return <button type="button" key={`${stamp(item)}-${index}`} className={index === selectedIndex ? "active" : ""} onClick={() => choosePoint(index)}><i /><time>{dateLabel(stamp(item))}</time><strong>{formatMetricValue(item[metric.key], metric)}</strong><span>{delta === null ? "Première valeur retenue" : `Écart précédent : ${delta > 0 ? "+" : ""}${delta} ${metric.unit}`}</span><ChevronRight size={17} /></button>; })}{retainedGaps.map((gap) => <article className="smart-history-gap" key={`${gap.from}-${gap.to}`}><i /><b>Intervalle sans observation retenue</b><span>{Math.round(Number(gap.duration_seconds || 0) / 60)} min entre {dateLabel(gap.from)} et {dateLabel(gap.to)}.</span><small>{gap.reason}</small></article>)}{!displayed.length ? <div className="smart-empty-state"><History size={23} /><h3>Aucune chronologie disponible</h3><p>Les prochaines observations biologiques apparaîtront ici.</p></div> : null}</div></section>
  </div>;
}

function SmartComparisonView({ biological, onSelectHistory }) {
  const [leftIndex, setLeftIndex] = useState(0);
  const [rightIndex, setRightIndex] = useState(1);
  const records = [biological.measurement, ...(biological.history || [])].filter(Boolean);
  const current = records[leftIndex] || records[0];
  const previous = records[rightIndex] || records[1];
  return <div className="smart-workspace-body">
    <section className="smart-comparison-head"><div><span className="smart-kicker">DEUX LECTURES BIOLOGIQUES</span><h3>Comparer sans transformer les valeurs en diagnostic.</h3></div><div className="smart-comparison-selectors"><label>Lecture A<select value={leftIndex} onChange={(event) => setLeftIndex(Number(event.target.value))}>{records.map((record, index) => <option key={`${stamp(record)}-${index}`} value={index}>{dateLabel(stamp(record))}</option>)}</select></label><label>Lecture B<select value={rightIndex} onChange={(event) => setRightIndex(Number(event.target.value))}>{records.map((record, index) => <option key={`${stamp(record)}-${index}`} value={index}>{dateLabel(stamp(record))}</option>)}</select></label></div></section>
    {current && previous ? <><div className="smart-comparison-grid">{METRICS.map((metric) => { const delta = metricDelta(current, previous, metric); return <article key={metric.key}><small>{metric.label}</small><div><span>{displayValue(previous, metric)}</span><b>{displayValue(current, metric)}</b></div><em className={delta === null ? "neutral" : delta > 0 ? "up" : delta < 0 ? "down" : "neutral"}>{delta === null ? "Valeur qualitative" : `${delta > 0 ? "+" : ""}${delta} ${metric.unit}`}</em></article>; })}</div><div className="smart-inline-actions"><button type="button" onClick={() => onSelectHistory?.(current, "temperature_c")}><ChevronLeft size={16} />Afficher A dans la scene</button><button type="button" onClick={() => onSelectHistory?.(previous, "temperature_c")}><ChevronRight size={16} />Afficher B dans la scene</button></div></> : <div className="smart-empty-state"><GitCompareArrows size={23} /><h3>Deux lectures sont nécessaires</h3><p>La comparaison apparaîtra lorsque la ruche disposera d'au moins deux observations biologiques.</p></div>}
  </div>;
}

function buildReport(twin, biological, insight = biological.insight) {
  const measurement = biological.measurement;
  const issues = insight?.retained_findings || insight?.issues || [];
  const assisted = insight?.assisted_summary && typeof insight.assisted_summary === "object" ? insight.assisted_summary : null;
  return [
    `Synthèse biologique - ${twin.hive_name}`,
    `Générée le ${new Date().toLocaleString("fr-FR")}`,
    `Dernière lecture : ${dateLabel(stamp(measurement))}`,
    `Niveau local : ${insight?.global_severity || "NON DISPONIBLE"}`,
    "",
    "Mesures biologiques :",
    ...METRICS.map((metric) => `- ${metric.label} : ${displayValue(measurement, metric)}`),
    "",
    `Écarts retenus : ${issues.length ? issues.map((issue) => `${issue.metric} (${issue.state})`).join(", ") : "Aucun"}`,
    ...(assisted ? [
      "",
      "Synthèse assistée Groq :",
      `- Situation actuelle : ${assisted.situation_actuelle}`,
      `- Évolution récente : ${assisted.evolution_recente}`,
      ...(assisted.points_a_retenir || []).map((item) => `- ${item}`),
      `- Limites : ${assisted.limites}`,
    ] : []),
    "",
    "Document descriptif : il ne constitue pas un diagnostic apicole et ne modifie aucune donnée de la ruche.",
  ].join("\n");
}

function pdfParagraph(pdf, text, x, y, width, lineHeight = 4.8) {
  const lines = pdf.splitTextToSize(String(text || "Non disponible"), width);
  pdf.text(lines, x, y);
  return y + lines.length * lineHeight;
}

function pdfMetricCard(pdf, x, y, width, label, value, accent) {
  pdf.setDrawColor(220, 230, 225);
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(x, y, width, 20, 2, 2, "FD");
  pdf.setFillColor(...accent);
  pdf.roundedRect(x, y, 2.5, 20, 1, 1, "F");
  pdf.setTextColor(103, 121, 139);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.text(label.toUpperCase(), x + 6, y + 7);
  pdf.setTextColor(25, 56, 82);
  pdf.setFontSize(11);
  pdf.text(value, x + 6, y + 14);
}

function drawReportTrend(pdf, history, x, y, width, height) {
  const values = history.map((record) => Number(record?.temperature_c)).filter(Number.isFinite);
  pdf.setDrawColor(224, 234, 229);
  pdf.setFillColor(248, 252, 250);
  pdf.roundedRect(x, y, width, height, 2, 2, "FD");
  if (values.length < 2) {
    pdf.setTextColor(108, 126, 144);
    pdf.setFontSize(9);
    pdf.text("Historique insuffisant pour tracer l'évolution de la température.", x + 8, y + height / 2);
    return;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const left = x + 9;
  const top = y + 7;
  const innerWidth = width - 18;
  const innerHeight = height - 15;
  pdf.setDrawColor(220, 231, 225);
  [0, 0.5, 1].forEach((ratio) => pdf.line(left, top + innerHeight * ratio, left + innerWidth, top + innerHeight * ratio));
  pdf.setDrawColor(22, 138, 89);
  pdf.setLineWidth(1.2);
  values.forEach((value, index) => {
    if (!index) return;
    const previous = values[index - 1];
    const previousX = left + ((index - 1) / (values.length - 1)) * innerWidth;
    const previousY = top + innerHeight - ((previous - min) / range) * innerHeight;
    const pointX = left + (index / (values.length - 1)) * innerWidth;
    const pointY = top + innerHeight - ((value - min) / range) * innerHeight;
    pdf.line(previousX, previousY, pointX, pointY);
  });
  pdf.setFillColor(22, 138, 89);
  values.forEach((value, index) => {
    const pointX = left + (index / (values.length - 1)) * innerWidth;
    const pointY = top + innerHeight - ((value - min) / range) * innerHeight;
    pdf.circle(pointX, pointY, 1.5, "F");
  });
  pdf.setTextColor(91, 110, 128);
  pdf.setFontSize(7.5);
  pdf.text(`${min.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} °C`, left, y + height - 3);
  pdf.text(`${max.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} °C`, left + innerWidth - 12, y + height - 3);
}

function exportBiologicalPdf(twin, biological, insight) {
  const measurement = biological.measurement || {};
  const assisted = insight?.assisted_summary && typeof insight.assisted_summary === "object" ? insight.assisted_summary : null;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  pdf.setFillColor(19, 49, 76);
  pdf.rect(0, 0, pageWidth, 34, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(20);
  pdf.text("I-BEE", margin, 15);
  pdf.setFontSize(11);
  pdf.text("Synthèse biologique de lecture", margin, 23);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.text(`Document généré le ${new Date().toLocaleString("fr-FR")}`, margin, 29);

  pdf.setTextColor(25, 56, 82);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text(twin.hive_name, margin, 46);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(96, 115, 134);
  pdf.text(`Dernière lecture : ${dateLabel(stamp(measurement))} · Niveau local : ${insight?.global_severity || "NON DISPONIBLE"}`, margin, 53);

  const cardWidth = (contentWidth - 8) / 3;
  pdfMetricCard(pdf, margin, 61, cardWidth, "Température", displayValue(measurement, METRICS[0]), [28, 159, 102]);
  pdfMetricCard(pdf, margin + cardWidth + 4, 61, cardWidth, "Humidité", displayValue(measurement, METRICS[1]), [42, 126, 229]);
  pdfMetricCard(pdf, margin + (cardWidth + 4) * 2, 61, cardWidth, "Poids", displayValue(measurement, METRICS[2]), [233, 146, 20]);
  pdfMetricCard(pdf, margin, 86, cardWidth, "Batterie", displayValue(measurement, METRICS[3]), [123, 101, 219]);
  pdfMetricCard(pdf, margin + cardWidth + 4, 86, cardWidth, "Porte", displayValue(measurement, METRICS[4]), [28, 159, 102]);
  pdfMetricCard(pdf, margin + (cardWidth + 4) * 2, 86, cardWidth, "Niveau sonore", displayValue(measurement, METRICS[5]), [233, 146, 20]);

  pdf.setTextColor(32, 72, 98);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text("Évolution récente de la température", margin, 119);
  drawReportTrend(pdf, [...(biological.history || []), measurement].filter(Boolean), margin, 124, contentWidth, 35);

  pdf.setFillColor(243, 249, 246);
  pdf.setDrawColor(207, 229, 216);
  pdf.roundedRect(margin, 166, contentWidth, assisted ? 65 : 34, 2, 2, "FD");
  pdf.setTextColor(20, 108, 67);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text(assisted ? "Synthèse assistée par Groq" : "Synthèse locale factuelle", margin + 7, 175);
  pdf.setTextColor(53, 80, 103);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  let y = 182;
  if (assisted) {
    y = pdfParagraph(pdf, `Situation actuelle : ${assisted.situation_actuelle}`, margin + 7, y, contentWidth - 14);
    y = pdfParagraph(pdf, `Évolution récente : ${assisted.evolution_recente}`, margin + 7, y + 2, contentWidth - 14);
    y = pdfParagraph(pdf, `À retenir : ${(assisted.points_a_retenir || []).join(" · ")}`, margin + 7, y + 2, contentWidth - 14);
    pdfParagraph(pdf, `Limites : ${assisted.limites}`, margin + 7, y + 2, contentWidth - 14);
  } else {
    const status = insight?.assistant_status === "missing_api_key" ? "Groq n'est pas configuré dans le backend." : "Groq n'a pas pu produire de synthèse pour cette lecture.";
    pdfParagraph(pdf, `${status} Le document conserve exclusivement les mesures disponibles et les calculs I-BEE.`, margin + 7, y, contentWidth - 14);
  }

  const issues = insight?.retained_findings || insight?.issues || [];
  const bottomY = assisted ? 238 : 210;
  pdf.setTextColor(32, 72, 98);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text("Écarts et cadre de lecture", margin, bottomY);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  const findingText = issues.length ? issues.map((issue) => `${issue.metric || issue.label || "Mesure"} : ${issue.state || issue.reason || "écart retenu"}`).join(" · ") : "Aucun écart de règle n'est retenu dans les données affichées.";
  pdfParagraph(pdf, findingText, margin, bottomY + 7, contentWidth);
  pdf.setTextColor(104, 121, 137);
  pdf.setFontSize(7.5);
  pdf.text("Document descriptif : il ne constitue pas un diagnostic apicole et ne modifie aucune donnée de la ruche.", margin, 280);
  pdf.text("I-BEE · Consultation biologique", pageWidth - margin - 52, 280);
  pdf.save(`synthese-biologique-${twin.hive_name}.pdf`);
}

function ExportableSummaryView({ twin, biological, refreshToken }) {
  const [copied, setCopied] = useState(false);
  const [insight, setInsight] = useState(biological.insight);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    if (biological.insight && refreshToken === 0) {
      setInsight(biological.insight);
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    getBiologicalInsight(twin.hive_id, { period: "24H" })
      .then((payload) => { if (active) setInsight(payload); })
      .catch(() => { if (active) setInsight(biological.insight); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [biological.insight, refreshToken, twin.hive_id]);
  const report = buildReport(twin, biological, insight);
  const assisted = insight?.assisted_summary && typeof insight.assisted_summary === "object" ? insight.assisted_summary : null;
  const groqStatus = insight?.provider === "groq" ? "Synthèse Groq générée" : insight?.assistant_status === "missing_api_key" ? "Groq non configuré" : loading ? "Génération en cours" : "Synthèse locale disponible";
  const copy = async () => {
    try { await copyText(report); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  };
  return <div className="smart-workspace-body">
    <section className="smart-report-intro"><FileText size={25} /><div><span className="smart-kicker">DOCUMENT DE LECTURE</span><h3>Synthèse biologique prête à partager</h3><p>Le document reprend les mesures, leur fraîcheur, l'évolution retenue et une reformulation assistée lorsqu'elle est disponible.</p></div><b className={insight?.provider === "groq" ? "is-groq" : ""}>{groqStatus}</b></section>
    <section className="smart-report-assistant"><div><BrainCircuit size={19} /><div><span className="smart-kicker">SYNTHÈSE INTELLIGENTE</span><h3>{assisted ? "Lecture reformulée par Groq" : "Lecture factuelle locale"}</h3></div></div>{assisted ? <div className="smart-report-assistant-grid"><article><b>Situation actuelle</b><p>{assisted.situation_actuelle}</p></article><article><b>Évolution récente</b><p>{assisted.evolution_recente}</p></article><article><b>Points à retenir</b><ul>{(assisted.points_a_retenir || []).map((item) => <li key={item}>{item}</li>)}</ul></article><article><b>Limites</b><p>{assisted.limites}</p></article></div> : <p>{insight?.assistant_status === "missing_api_key" ? "Ajoutez une clé Groq valide dans l'environnement du backend puis redémarrez-le pour enrichir ce document." : "Les données restent lisibles sous forme factuelle ; la reformulation assistée sera ajoutée lorsque Groq répondra."}</p>}</section>
    <pre className="smart-report-preview">{report}</pre>
    <div className="smart-report-actions"><button type="button" onClick={copy}><Copy size={17} />{copied ? "Copiée" : "Copier"}</button><button type="button" className="primary" onClick={() => exportBiologicalPdf(twin, biological, insight)}><Download size={17} />Télécharger le PDF</button></div>
  </div>;
}

function operationalReportSeverity(twin) {
  const signals = twin.signals || [];
  if (signals.some((signal) => String(signal.local_severity || "NORMAL").toUpperCase() === "CRITICAL")) {
    return "CRITICAL";
  }
  if (signals.some((signal) => ["WARNING", "DEGRADED"].includes(String(signal.local_severity || "NORMAL").toUpperCase()))) {
    return "WARNING";
  }
  return "NORMAL";
}

function operationalReportSeverityLabel(severity) {
  return severity === "CRITICAL" ? "CRITIQUE" : severity === "WARNING" ? "À SURVEILLER" : "NORMAL";
}

function exportOperationalPdf(twin) {
  const labels = { LID_CLOSED: "Porte", MAIN_POWER_PRESENT: "Alim. principale", BACKUP_POWER_AVAILABLE: "Alim. secondaire", POWER_VOLTAGE: "Tension", COMMUNICATION_AVAILABILITY: "Disponibilité" };
  const severity = operationalReportSeverityLabel(operationalReportSeverity(twin));
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 16;
  const width = pageWidth - margin * 2;
  pdf.setFillColor(19, 49, 76);
  pdf.rect(0, 0, pageWidth, 34, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(19);
  pdf.text("I-BEE", margin, 15);
  pdf.setFontSize(11);
  pdf.text("Rapport état opérationnel", margin, 23);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text(`Généré le ${new Date().toLocaleString("fr-FR")}`, margin, 29);
  pdf.setTextColor(25, 56, 82);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(twin.hive_name, margin, 48);
  pdf.setFontSize(10);
  pdf.setTextColor(96, 115, 134);
  pdf.text(`État global : ${severity} · Révision ${twin.revision || "—"}`, margin, 56);
  const cardWidth = (width - 8) / 3;
  pdfMetricCard(pdf, margin, 66, cardWidth, "État global", severity, [28, 159, 102]);
  pdfMetricCard(pdf, margin + cardWidth + 4, 66, cardWidth, "Signaux", `${(twin.signals || []).length} évalués`, [42, 126, 229]);
  pdfMetricCard(pdf, margin + (cardWidth + 4) * 2, 66, cardWidth, "Actualisation", dateLabel(twin.last_projected_at), [233, 146, 20]);
  pdf.setTextColor(32, 72, 98);
  pdf.setFontSize(11);
  pdf.text("Signaux opérationnels", margin, 101);
  (twin.signals || []).forEach((signal, index) => {
    const y = 108 + index * 25;
    const localSeverity = String(signal.local_severity || "NORMAL").toUpperCase();
    const color = localSeverity === "CRITICAL" ? [223, 80, 88] : localSeverity === "WARNING" ? [233, 154, 27] : [28, 159, 102];
    pdfMetricCard(pdf, margin, y, width, labels[signal.signal_type] || signal.signal_type, `${signal.current_state || "Indisponible"} · ${localSeverity}`, color);
  });
  pdf.setTextColor(96, 115, 134);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text("I-BEE · Supervision opérationnelle", margin, 278);
  pdf.save(`rapport-operationnel-${twin.hive_name}.pdf`);
}

function buildOperationalReport(twin) {
  const labels = { LID_CLOSED: "Porte", MAIN_POWER_PRESENT: "Alim. principale", BACKUP_POWER_AVAILABLE: "Alim. secondaire", POWER_VOLTAGE: "Tension", COMMUNICATION_AVAILABILITY: "Disponibilité" };
  const severity = operationalReportSeverityLabel(operationalReportSeverity(twin));
  return [
    `Rapport état opérationnel - ${twin.hive_name}`,
    `Généré le ${new Date().toLocaleString("fr-FR")}`,
    `État global : ${severity}`,
    "",
    "Signaux opérationnels :",
    ...(twin.signals || []).map((signal) => `- ${labels[signal.signal_type] || signal.signal_type} : ${signal.current_state || "Indisponible"} (${signal.local_severity || "NORMAL"})`),
    "",
    `Révision : ${twin.revision || "—"}`,
    `Dernière actualisation : ${dateLabel(twin.last_projected_at)}`,
  ].join("\n");
}

function OperationalReportView({ twin }) {
  const labels = { LID_CLOSED: "Porte", MAIN_POWER_PRESENT: "Alim. principale", BACKUP_POWER_AVAILABLE: "Alim. secondaire", POWER_VOLTAGE: "Tension", COMMUNICATION_AVAILABILITY: "Disponibilité" };
  const severityCode = operationalReportSeverity(twin);
  const severity = operationalReportSeverityLabel(severityCode);
  const report = buildOperationalReport(twin);
  const copy = () => copyText(report);
  return <div className="smart-workspace-body operational-report-view">
    <section className="smart-report-intro operational-report-intro"><FileText size={25} /><div><span className="smart-kicker">RAPPORT OPÉRATIONNEL</span><h3>État courant de la ruche</h3><p>Lecture structurée des cinq signaux opérationnels retenus.</p></div><b className={`operational-report-status ${severityCode.toLowerCase()}`}>{severity}</b></section>
    <section className="operational-report-signals"><header><div><span className="smart-kicker">SIGNAUX ÉVALUÉS</span><h3>Signaux opérationnels</h3></div><span>{(twin.signals || []).length} signaux</span></header><div>{(twin.signals || []).map((signal) => <article key={signal.signal_type} className={String(signal.local_severity || "NORMAL").toLowerCase()}><span>{labels[signal.signal_type] || signal.signal_type}</span><b>{signal.current_state || "Indisponible"}</b><em>{signal.local_severity || "NORMAL"}</em></article>)}</div></section>
    <pre className="smart-report-preview">{report}</pre>
    <div className="smart-report-actions"><button type="button" onClick={copy}><Copy size={17} />Copier</button><button type="button" className="primary" onClick={() => exportOperationalPdf(twin)}><Download size={17} />Télécharger le PDF</button></div>
  </div>;
}

function ViewForTool({ tool, operational = false, ...props }) {
  if (tool === "summary") return <SmartSummaryView {...props} />;
  if (tool === "explain") return <StateExplanationView {...props} />;
  if (tool === "history") return <SmartHistoryView {...props} />;
  if (tool === "compare") return <SmartComparisonView {...props} />;
  return operational ? <OperationalReportView {...props} /> : <ExportableSummaryView {...props} />;
}

export default function SmartToolWorkspace({ tool, twin, biological, onClose, onRefresh, onSelectHistory, operational = false }) {
  const [closing, setClosing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  if (typeof document === "undefined") return null;
  const closeWorkspace = () => {
    setClosing(true);
    window.setTimeout(onClose, 200);
  };
  const refreshWorkspace = () => {
    setRefreshVersion((version) => version + 1);
    return onRefresh?.();
  };
  return createPortal(<div className={`smart-workspace-overlay${closing ? " is-closing" : ""}`} role="dialog" aria-modal="true" aria-label={TOOL_META[tool].title}>
    <div className="smart-workspace-backdrop" onClick={closeWorkspace} />
    <section className={`smart-workspace-shell${tool === "history" ? " smart-workspace-history-shell" : ""}`}>
      <WorkspaceHeader tool={tool} twin={twin} onClose={closeWorkspace} onReturnToTools={closeWorkspace} operational={operational} />
      <ViewForTool tool={tool} operational={operational} twin={twin} biological={biological} onRefresh={refreshWorkspace} refreshToken={refreshVersion} onSelectHistory={onSelectHistory} />
    </section>
  </div>, document.body);
}
