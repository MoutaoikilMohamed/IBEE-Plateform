import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SimulationLauncherCard } from "../../features/simulation";
import { ArrowUpDown, BrainCircuit, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Focus, GripVertical, KeyRound, Layers3, LayoutGrid, List as ListIcon, LogOut, MonitorCog, RotateCcw, Search, UserRoundCheck, Users } from "lucide-react";
import UnityOperationalTwinScene from "../../features/unity/UnityOperationalTwinScene";
import OperationalTwinFleetWorkspace from "../../features/operationalTwin/OperationalTwinFleetWorkspace";
import ProjectedTwinsExplorer from "../../features/operationalTwin/ProjectedTwinsExplorer";
import "../../features/operationalTwin/operationalTwinDrilldown.css";
import "../../features/operationalTwin/operationalTwinImmersive.css";
import useAuthStore from "../../store/useAuthStore";
import { createOperationalTwinAnnotation, getOperationalTwinAnnotations, getRecentSimulations } from "../../api/operationalSupervision";
import { createAnomalyFromEvent } from "../../api/incidentCoordination";
import BiologicalObservationPanel from "../../features/biologicalState/BiologicalObservationPanel";
import OperationalTwinToolbox from "../../features/operationalTwin/OperationalTwinToolbox";
import sourceAsset from "../../assets/server.png";
import contractAsset from "../../assets/contract.png";
import adapterAsset from "../../assets/adapter.png";
import controlAsset from "../../assets/controle.png";
import decisionAsset from "../../assets/decision.png";
import twinAsset from "../../assets/operationnalShadow.png";
import routeLineAsset from "../../assets/line.png";
import chirpStackAsset from "../../assets/chirpstack.png";
import ttnAsset from "../../assets/ttn.png";
import operationalSignalsAsset from "../../assets/operationnal.png";
import "./operationalPolicies.css";
import "./operationalDashboard.css";
import "../../features/operationalTwin/operationalTwinLayout.css";
import {
  ArrowLeft, ArrowRight, ArrowsIn, ArrowsOut, Bell, Broadcast, CaretRight, Clock, Cube, Flask, Gear, House,
  FileText, ListChecks, NotePencil, Pause, Play, Pulse, ShieldCheck, SlidersHorizontal, WarningCircle, X,
} from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";
import HiveContextMessaging
from "../../features/operationalTwin/HiveContextMessaging";
import HiveSimulationWorkspace from "../../features/operationalTwin/HiveSimulationWorkspace";
import HivePlaybackWorkspace from "../../features/operationalTwin/HivePlaybackWorkspace";
import PlaybackPeriodSummary from "../../features/operationalTwin/PlaybackPeriodSummary";
import AdvancedReplayConsole from "../../features/operationalTwin/AdvancedReplayConsole";
import { THREE_D_PREFERENCE_KEY } from "../../features/operationalTwin/ThreeDReadinessGate";

const SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Porte",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Alimentation secondaire",
  INSIDE_GEOFENCE: "Zone autorisée",
  BIO_TEMPERATURE: "Température",
  BIO_HUMIDITY: "Humidité",
  BIO_WEIGHT: "Poids",
  BIO_BATTERY: "Batterie",
  BIO_DOOR: "Porte",
  BIO_SOUND: "Niveau sonore",
  POWER_VOLTAGE: "Tension d’alimentation",
  COMMUNICATION_AVAILABILITY: "Disponibilité",
};

const ANNOTATION_CATEGORIES = [
  ["OBSERVATION", "Observation"],
  ["ACTION_REQUISE", "Action requise"],
  ["INFORMATION", "Information"],
  ["INSPECTION", "Inspection"],
];

const ANNOTATION_VISIBILITIES = [
  ["APICULTEUR_SUPERVISEUR", "Apiculteur et superviseur"],
  ["SUPERVISEUR", "Superviseur uniquement"],
  ["ADMINISTRATION", "Administration uniquement"],
];

const ANNOTATION_STATUSES = [
  ["OUVERTE", "Ouverte"],
  ["PLANIFIEE", "Planifiée"],
  ["RESOLUE", "Résolue"],
];

function tone(value) {
  const state = String(value || "").toUpperCase();
  if (["NORMAL", "OK", "TRUE", "CONFIGURED", "ACTIVE"].includes(state)) return "ok";
  if (["DEGRADED", "WARNING", "FALSE", "READY"].includes(state)) return "warn";
  if (["CRITICAL", "FAULT", "UNKNOWN", "DISCONNECTED"].includes(state)) return "bad";
  return "neutral";
}

function date(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(parsed);
}

function timestamp(value) {
  const parsed = new Date(value || 0);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function searchable(...values) {
  return values.flat(Infinity).filter(Boolean).join(" ").toLocaleLowerCase("fr");
}

function copyText(value) {
  if (!value) return Promise.resolve(false);
  return navigator.clipboard?.writeText(String(value)).then(() => true).catch(() => false) || Promise.resolve(false);
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function durationLabel(start, end) {
  const delta = timestamp(end) - timestamp(start);
  if (!Number.isFinite(delta) || delta < 0) return "—";
  if (delta < 1000) return `${delta} ms`;
  if (delta < 60000) return `${(delta / 1000).toFixed(delta < 10000 ? 1 : 0)} s`;
  return `${Math.floor(delta / 60000)} min ${Math.floor((delta % 60000) / 1000)} s`;
}

const SEVERITY_PRIORITY = { CRITICAL: 4, WARNING: 3, DEGRADED: 2, NORMAL: 1 };
const SEVERITY_COLORS = {
  NORMAL: "#1ca36a",
  DEGRADED: "#7562e8",
  WARNING: "#e58b13",
  CRITICAL: "#d8515c",
};

// Bascule locale : false restaure les données projetées normales.
const operational = false;
const OPERATIONAL_STATIC_NOW = "2026-08-27T15:29:07+01:00";

const OPERATIONAL_HIVE_STATES = [
  { severity: "NORMAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,4 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "NORMAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,1 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "WARNING", signals: [["LID_CLOSED", "Ouverte", "WARNING"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,2 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "NORMAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,3 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "WARNING", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Indisponible", "WARNING"], ["POWER_VOLTAGE", "11,8 V", "WARNING"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "CRITICAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Indisponible", "CRITICAL"], ["BACKUP_POWER_AVAILABLE", "Indisponible", "CRITICAL"], ["POWER_VOLTAGE", "9,6 V", "CRITICAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "NORMAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,0 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "WARNING", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "10,7 V", "WARNING"], ["COMMUNICATION_AVAILABILITY", "Récente", "NORMAL"]] },
  { severity: "CRITICAL", signals: [["LID_CLOSED", "Fermée", "NORMAL"], ["MAIN_POWER_PRESENT", "Disponible", "NORMAL"], ["BACKUP_POWER_AVAILABLE", "Disponible", "NORMAL"], ["POWER_VOLTAGE", "12,2 V", "NORMAL"], ["COMMUNICATION_AVAILABILITY", "Silence prolongé", "CRITICAL"]] },
];

const OPERATIONAL_REASON_BY_HIVE = {
  3: "PORTE_OUVERTE",
  5: "ALIMENTATION_SECONDAIRE_INDISPONIBLE",
  6: "ABSENCE_SIMULTANEE_DES_ALIMENTATIONS",
  8: "TENSION_FAIBLE",
  9: "SILENCE_PROLONGE",
};

const OPERATIONAL_SIGNAL_LABELS = {
  POWER_VOLTAGE: "Tension d’alimentation",
  COMMUNICATION_AVAILABILITY: "Disponibilité",
};

function operationalDashboardData() {
  const now = timestamp(OPERATIONAL_STATIC_NOW);
  const hives = OPERATIONAL_HIVE_STATES.map((state, index) => ({
    id: `static-hive-${index + 1}`,
    hive_id: index + 1,
    hive_name: `Ruche ${String(index + 1).padStart(2, "0")}`,
    beekeeper_name: "Rucher central",
    apiary_name: "Rucher central",
    global_severity: state.severity,
    last_observed_at: new Date(now - (index + 2) * 60 * 1000).toISOString(),
    last_projected_at: new Date(now - (index + 2) * 60 * 1000).toISOString(),
    revision: 7 + index,
    signals: state.signals.map(([signal_type, current_state, local_severity]) => ({
      id: `${index + 1}-${signal_type}`,
      signal_type,
      current_state,
      local_severity,
      acquisition_status: "OK",
      admissible: true,
    })),
  }));
  const decisions = Object.entries(OPERATIONAL_REASON_BY_HIVE).map(([hive_id, reason], index) => ({
    id: `static-decision-${hive_id}`,
    hive_id: Number(hive_id),
    hive_name: `Ruche ${String(hive_id).padStart(2, "0")}`,
    primary_reasons: [reason],
    global_severity: hives[Number(hive_id) - 1].global_severity,
    evaluated_at: new Date(now - (index + 1) * 7 * 60 * 1000).toISOString(),
  }));
  const trend_transitions = [
    ["NORMAL", 5], ["WARNING", 4], ["CRITICAL", 3], ["NORMAL", 2], ["WARNING", 1],
  ].map(([severity, hoursAgo], index) => ({
    id: `static-transition-${index}`,
    severity,
    projected_at: new Date(now - hoursAgo * 60 * 60 * 1000).toISOString(),
  }));
  return {
    twins: hives,
    decisions,
    trend_transitions,
    summary: { twins_total: 9, normal: 5, warning: 3, degraded: 0, critical: 1, decisions_total: 9 },
  };
}

const BIOLOGICAL_SCENE_METRICS = [
  { signal_type: "BIO_TEMPERATURE", field: "temperature_c", label: "Température", unit: " °C" },
  { signal_type: "BIO_HUMIDITY", field: "humidity_pct", label: "Humidité", unit: " %" },
  { signal_type: "BIO_WEIGHT", field: "weight_kg", label: "Poids", unit: " kg" },
  { signal_type: "BIO_BATTERY", field: "battery_v", label: "Batterie", unit: " V" },
  { signal_type: "BIO_DOOR", field: "door_open", label: "Porte", unit: "" },
  { signal_type: "BIO_SOUND", field: "sound_level", label: "Niveau sonore", unit: " dB" },
];

const BIOLOGICAL_RULE_KEYS = {
  temperature_c: "temperature",
  humidity_pct: "humidity",
  battery_v: "battery",
  door_open: "door",
  weight_kg: "weight",
};

function biologicalMetricState(field, value, insight) {
  if (value === null || value === undefined || value === "") return "degraded";
  const ruleKey = BIOLOGICAL_RULE_KEYS[field];
  const decision = (insight?.decisions || insight?.issues || []).find((item) => item.metric === ruleKey);
  if (decision?.severity) return decision.severity.toLowerCase();
  if (field === "temperature_c") return value < 25 || value > 40 ? "critical" : value < 30 || value > 37 ? "warning" : "normal";
  if (field === "humidity_pct") return value < 30 || value > 85 ? "critical" : value < 40 || value > 75 ? "warning" : "normal";
  if (field === "battery_v") return value < 3.1 ? "critical" : value < 3.5 ? "degraded" : "normal";
  if (field === "door_open") return value ? "warning" : "normal";
  if (field === "sound_level") return value >= 90 ? "critical" : value >= 70 ? "warning" : "normal";
  return "normal";
}

function biologicalSceneSensors(measurement, insight) {
  return BIOLOGICAL_SCENE_METRICS.map((metric) => {
    const value = measurement?.[metric.field] ?? null;
    const state = biologicalMetricState(metric.field, value, insight);
    const renderedValue = metric.field === "door_open"
      ? value === null ? "Indisponible" : value ? "Ouverte" : "Fermée"
      : value === null ? "Indisponible" : `${value}${metric.unit}`;
    return {
      signal_type: metric.signal_type,
      label: metric.label,
      value,
      renderedValue,
      acquisition_status: value === null ? "UNKNOWN" : "OK",
      local_severity: state.toUpperCase(),
      scene_state: state,
    };
  });
}

function biologicalSceneSeverity(sensors) {
  const highest = sensors.reduce((result, sensor) => (
    (SEVERITY_PRIORITY[sensor.local_severity] || 0) > (SEVERITY_PRIORITY[result] || 0)
      ? sensor.local_severity
      : result
  ), "NORMAL");
  return highest;
}

function formatBiologicalValue(value, metric) {
  if (value === null || value === undefined || value === "") return "Indisponible";
  if (metric.field === "door_open") return value ? "Ouverte" : "Fermée";
  return `${value}${metric.unit}`;
}

function dashboardDate(value) {
  if (!value) return "Aucune observation";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Horodatage indisponible";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function dashboardFreshness(value) {
  const observedAt = timestamp(value);
  if (!observedAt) return { label: "Non reçue", tone: "bad" };
  const ageMinutes = Math.max(0, Math.round(((operational ? timestamp(OPERATIONAL_STATIC_NOW) : Date.now()) - observedAt) / 60000));
  if (ageMinutes <= 15) return { label: "Récente", tone: "ok" };
  if (ageMinutes <= 60) return { label: `${ageMinutes} min`, tone: "warn" };
  if (ageMinutes < 1440) return { label: `${Math.round(ageMinutes / 60)} h`, tone: "warn" };
  return { label: "À vérifier", tone: "bad" };
}

function dashboardPrimaryReason(twin, decisions) {
  const decision = decisions.find((item) => Number(item.hive_id) === Number(twin.hive_id));
  const reasons = Array.isArray(decision?.primary_reasons)
    ? decision.primary_reasons
    : [decision?.primary_reasons].filter(Boolean);
  if (reasons.length) return reasons[0].replaceAll("_", " ");
  const eventReason = twin.events?.[0]?.reason_codes;
  if (Array.isArray(eventReason) && eventReason.length) return eventReason[0].replaceAll("_", " ");
  return twin.global_severity === "NORMAL" ? "État conforme" : "Analyse requise";
}

function dashboardPrimarySignal(twin) {
  const signal = [...(twin.signals || [])]
    .sort((left, right) => (SEVERITY_PRIORITY[right.local_severity] || 0) - (SEVERITY_PRIORITY[left.local_severity] || 0))[0];
  if (!signal || signal.local_severity === "NORMAL") return "Tous les signaux sont normaux";
  return `${SIGNAL_LABELS[signal.signal_type] || signal.signal_type} · ${signal.current_state || "À vérifier"}`;
}

function dashboardSeverityLabel(value) {
  return { NORMAL: "NORMAL", WARNING: "À SURVEILLER", CRITICAL: "CRITIQUE", DEGRADED: "À SURVEILLER" }[value] || "INCONNU";
}

const OPERATIONAL_DETAIL_SIGNALS = [
  ["LID_CLOSED", "Porte"],
  ["MAIN_POWER_PRESENT", "Alim. principale"],
  ["BACKUP_POWER_AVAILABLE", "Alim. secondaire"],
  ["POWER_VOLTAGE", "Tension"],
  ["COMMUNICATION_AVAILABILITY", "Disponibilité"],
];

function OperationalSignalPanel({ twin, selectedSignal, onSelect }) {
  const signals = twin.signals || [];
  return <aside className="fleet-twin-operational-panel" aria-label="État courant des signaux">
    <header><div><span className="section-kicker">PANNEAU DROIT</span><h2>État courant des signaux</h2><p>Résultats de l’observation opérationnelle</p></div><span className="operational-panel-pulse"><i /> LIVE</span></header>
    <div className="operational-signal-list">{OPERATIONAL_DETAIL_SIGNALS.map(([type, label], index) => {
      const signal = signals.find((item) => item.signal_type === type);
      const severity = String(signal?.local_severity || "NORMAL").toLowerCase();
      return <button type="button" key={type} className={`operational-signal-row ${severity} ${selectedSignal === type ? "selected" : ""}`} onClick={() => onSelect(type)}>
        <span className="operational-signal-index">0{index + 1}</span><span className="operational-signal-copy"><b>{label}</b><small>{type === "COMMUNICATION_AVAILABILITY" ? "État dérivé · communication" : "Signal opérationnel contrôlé"}</small></span><span className={`operational-signal-state ${severity}`}>{signal?.current_state || "Indisponible"}</span><span className={`operational-signal-dot ${severity}`}>{severity === "critical" ? "!" : severity === "warning" ? "!" : "✓"}</span>
      </button>;
    })}</div>
    <footer><span>État global</span><b className={String(twin.global_severity || "NORMAL").toLowerCase()}>{dashboardSeverityLabel(twin.global_severity)}</b></footer>
  </aside>;
}

/**
 * Point d'entrée métier du superviseur.
 * Il compose les états déjà projetés : aucun calcul supplémentaire n'est
 * introduit ici, afin que le dashboard reste une vue de pilotage fiable.
 */
export function OperationalDashboardPage({ data, openTwin, openEvent, go, open3DSupervision }) {
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [chartFocus, setChartFocus] = useState("ALL");
  const [leftPanelView, setLeftPanelView] =useState("tools");
  const [replayOpen, setReplayOpen] =useState(false);
  const [replayIndex, setReplayIndex] =useState(0);
  const [replayPlaying, setReplayPlaying] =useState(false);
  const staticDashboard = operationalDashboardData();
  const dashboardData = operational ? staticDashboard : data;
  const summary = dashboardData.summary || {};
  const twins = [...(dashboardData.twins || [])].sort((left, right) => {
    const severity = (SEVERITY_PRIORITY[right.global_severity] || 0)
      - (SEVERITY_PRIORITY[left.global_severity] || 0);
    return severity || timestamp(right.last_projected_at) - timestamp(left.last_projected_at);
  });
  const decisions = [...(dashboardData.decisions || [])].sort(
    (left, right) => timestamp(right.evaluated_at) - timestamp(left.evaluated_at),
  );
  const attentionCount = Number(summary.warning || 0) + Number(summary.degraded || 0);
  const criticalCount = Number(summary.critical || 0);
  const priorityTwins = twins.filter((twin) => twin.global_severity !== "NORMAL").slice(0, 4);
  const displayedPriorities = priorityTwins.length ? priorityTwins : twins.slice(0, 4);
  const severityCards = [
    { key: "NORMAL", label: "Conformes", value: Number(summary.normal || 0), tone: "ok" },
    { key: "WARNING", label: "À surveiller", value: Number(summary.warning || 0), tone: "warn" },
    { key: "CRITICAL", label: "Critiques", value: Number(summary.critical || 0), tone: "bad" },
  ];
  const filteredPriorities = severityFilter === "ALL"
    ? displayedPriorities
    : twins.filter((twin) => twin.global_severity === severityFilter).slice(0, 4);
  const chartEvents = [...(dashboardData.trend_transitions || [])]
    .sort((left, right) => timestamp(left.projected_at || left.observed_at) - timestamp(right.projected_at || right.observed_at));
  const trendEnd = operational ? timestamp(OPERATIONAL_STATIC_NOW) : Date.now();
  const trendStart = trendEnd - (6 * 60 * 60 * 1000);
  const trendData = Array.from({ length: 6 }, (_, index) => {
    const from = trendStart + (index * 60 * 60 * 1000);
    const until = from + (60 * 60 * 1000);
    const events = chartEvents.filter((event) => {
      const eventTime = timestamp(event.projected_at || event.observed_at);
      return eventTime >= from && eventTime < until;
    });
    return {
      label: new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(from)),
      normal: events.filter((event) => event.severity === "NORMAL").length,
      attention: events.filter((event) => ["WARNING", "DEGRADED"].includes(event.severity)).length,
      critical: events.filter((event) => event.severity === "CRITICAL").length,
    };
  });
  return (
    <section className="supervisor-dashboard">
      <PageHeader
        eyebrow="SUPERVISION OPÉRATIONNELLE"
        title="Tableau de bord"
        actions={<>
          <button type="button" className="btn primary" onClick={() => open3DSupervision?.()}>
            <Cube size={16} /> Ouvrir la supervision 3D
          </button>
        </>}
      />

      {!operational && data.error && (
        <div className="dashboard-status dashboard-status-error">
          <WarningCircle size={19} />
          <span>Les données opérationnelles ne sont pas disponibles pour le moment.</span>
          <button type="button" onClick={() => data.refresh?.()}>Réessayer</button>
        </div>
      )}

      <section className="dashboard-command-center two-columns">
        <div className="dashboard-command-copy">
          <span className="section-kicker">CENTRE DE PILOTAGE</span>
          <h2>{criticalCount > 0 ? "Certaines ruches demandent une attention prioritaire." : "La flotte ne présente pas de priorité critique."}</h2>
          <p>{criticalCount > 0
            ? `${criticalCount} ruche${criticalCount > 1 ? "s" : ""} critique${criticalCount > 1 ? "s" : ""} et ${attentionCount} état${attentionCount > 1 ? "s" : ""} à suivre nécessitent une lecture ciblée.`
            : "Les observations admises alimentent les états projetés et la file de supervision."}</p>
          <div className="dashboard-command-actions">
            <button type="button" className="btn primary" onClick={() => go?.("twins")}>
              <Cube size={16} /> Explorer la flotte
            </button>
            <button type="button" className="btn secondary" onClick={() => go?.("decisions")}>
              <ListChecks size={16} /> Décisions récentes
            </button>
          </div>
        </div>

        <div className="dashboard-severity-stack" aria-label="États opérationnels actuels">
          <div className="dashboard-severity-heading">
            <span className="section-kicker">ÉTATS ACTUELS</span>
            <small>{severityFilter === "ALL" ? "Cliquez un état pour focaliser la file" : `Filtre actif : ${severityFilter}`}</small>
          </div>
          <div className="dashboard-severity-bars">
            {severityCards.map((item) => {
              const total = Math.max(twins.length, 1);
              const share = Math.round((item.value / total) * 100);
              return (
                <button
                  type="button"
                  key={item.key}
                  className={`dashboard-severity-bar ${item.tone} ${severityFilter === item.key ? "active" : ""}`}
                  style={{ "--bar-share": `${share}%` }}
                  onClick={() => setSeverityFilter((current) => current === item.key ? "ALL" : item.key)}
                  aria-pressed={severityFilter === item.key}
                >
                  <b>{item.value}</b>
                  <small>{item.label}</small>
                  <em>{share}% de la flotte</em>
                  <span className="dashboard-severity-pulse" aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <button type="button" className="dashboard-reset-filter" onClick={() => setSeverityFilter("ALL")}>
            {severityFilter === "ALL" ? "Toutes les sévérités" : "Réinitialiser le filtre"}
          </button>
        </div>

      </section>

      <div className="dashboard-kpi-grid">
        <button type="button" className="dashboard-kpi blue" onClick={() => go?.("twins")}>
          <span className="dashboard-kpi-icon"><Cube size={19} /></span>
          <span><small>Ruches supervisées</small><strong>9</strong><em>1 rucher actif</em></span>
          <i className="dashboard-mini-bars" aria-hidden="true"><b /><b /><b /><b /></i>
        </button>
        <button type="button" className="dashboard-kpi green" onClick={() => setSeverityFilter("NORMAL")}>
          <span className="dashboard-kpi-icon"><ShieldCheck size={19} /></span>
          <span><small>États conformes</small><strong>{summary.normal ?? 0}</strong><em>sans alerte active</em></span>
          <i className="dashboard-mini-bars" aria-hidden="true"><b /><b /><b /><b /></i>
        </button>
        <button type="button" className="dashboard-kpi amber" onClick={() => setSeverityFilter("WARNING")}>
          <span className="dashboard-kpi-icon"><WarningCircle size={19} /></span>
          <span><small>À suivre</small><strong>{attentionCount}</strong><em>anomalies à suivre</em></span>
          <i className="dashboard-mini-bars" aria-hidden="true"><b /><b /><b /><b /></i>
        </button>
        <button type="button" className="dashboard-kpi red" onClick={() => setSeverityFilter("CRITICAL")}>
          <span className="dashboard-kpi-icon"><Pulse size={19} /></span>
          <span><small>Priorité critique</small><strong>{criticalCount}</strong><em>à qualifier en premier</em></span>
          <i className="dashboard-mini-bars" aria-hidden="true"><b /><b /><b /><b /></i>
        </button>
      </div>

      <section className="dashboard-visual-grid single-panel" aria-label="Visualisations opérationnelles">
        <section className="panel dashboard-trend-panel">
          <div className="panel-head dashboard-visual-head">
            <div>
              <Pulse size={18} />
              <div>
                <span className="section-kicker">TÉLÉMÉTRIE OPÉRATIONNELLE</span>
                <strong>Transitions d’état sur la période</strong>
              </div>
            </div>
            <span className="dashboard-chart-caption">6 dernières heures</span>
          </div>
          <div className="dashboard-trend-legend" aria-label="Légende du graphique">
            <span><i className="normal" />Vers conforme</span>
            <span><i className="attention" />Vers à surveiller</span>
            <span><i className="critical" />Vers critique</span>
          </div>
          <div className="dashboard-chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 12, right: 18, left: -20, bottom: 2 }}>
                <defs>
                  <linearGradient id="dashboardNormalArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SEVERITY_COLORS.NORMAL} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={SEVERITY_COLORS.NORMAL} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="dashboardAttentionArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SEVERITY_COLORS.WARNING} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={SEVERITY_COLORS.WARNING} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="dashboardCriticalArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SEVERITY_COLORS.CRITICAL} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={SEVERITY_COLORS.CRITICAL} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e8efea" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#8795a5", fontSize: 10 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#8795a5", fontSize: 10 }} />
                <Tooltip
                  contentStyle={{ border: "1px solid #dfe9e2", borderRadius: 8, boxShadow: "0 12px 24px rgba(32, 58, 45, .12)", fontSize: 11 }}
                  labelStyle={{ color: "#173153", fontWeight: 800 }}
                />
                <Area type="monotone" dataKey="normal" name="Vers conforme" stroke={SEVERITY_COLORS.NORMAL} strokeWidth={2.5} fill="url(#dashboardNormalArea)" />
                <Area type="monotone" dataKey="attention" name="Vers à surveiller" stroke={SEVERITY_COLORS.WARNING} strokeWidth={2.5} fill="url(#dashboardAttentionArea)" />
                <Area type="monotone" dataKey="critical" name="Vers critique" stroke={SEVERITY_COLORS.CRITICAL} strokeWidth={2.5} fill="url(#dashboardCriticalArea)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

      </section>

      <section className="panel dashboard-health-map-panel">
        <div className="panel-head dashboard-visual-head">
          <div>
            <LayoutGrid size={18} />
            <div>
              <span className="section-kicker">ÉTAT DES RUCHES</span>
              <strong>État actuel des ruches projetées</strong>
            </div>
          </div>
          <span className="dashboard-chart-caption">Cliquez une ruche pour ouvrir le détail</span>
        </div>
        <div className="dashboard-health-map">
          {twins.slice(0, 16).map((twin) => {
            const severity = twin.global_severity || "NORMAL";
            const anomalousSignals = (twin.signals || []).filter((signal) => tone(signal.local_severity || signal.acquisition_status) !== "ok").length;
            return (
              <button
                type="button"
                key={twin.id}
                className={`dashboard-health-cell ${tone(severity)} ${chartFocus === severity ? "focused" : ""}`}
                onMouseEnter={() => setChartFocus(severity)}
                onFocus={() => setChartFocus(severity)}
                onClick={() => openTwin?.(twin.hive_id)}
              >
                <span className="dashboard-health-cell-top"><i /><em>{dashboardSeverityLabel(severity)}</em></span>
                <strong>{twin.hive_name || `Ruche ${twin.hive_id}`}</strong>
                <small>{twin.beekeeper_name || "Rucher non associé"}</small>
                <b>{anomalousSignals ? `${anomalousSignals} signal${anomalousSignals > 1 ? "x" : ""} à suivre` : "Signaux conformes"}</b>
              </button>
            );
          })}
          {!data.loading && twins.length === 0 && <div className="dashboard-empty">Aucune ruche à visualiser.</div>}
        </div>
      </section>

      <div className="supervisor-dashboard-grid single-panel">
        <section className="panel dashboard-priorities-panel">
          <div className="panel-head">
            <div>
              <WarningCircle size={18} />
              <div>
                <span className="section-kicker">PRIORITÉS DE SUPERVISION</span>
                <strong>Ruches à examiner</strong>
              </div>
            </div>
            <span className="muted-count">{filteredPriorities.length} affichée(s)</span>
          </div>

          <div className="dashboard-priority-list">
            {filteredPriorities.map((twin) => {
              const freshness = dashboardFreshness(twin.last_observed_at);
              return (
                <button
                  type="button"
                  className={`dashboard-priority-item ${tone(twin.global_severity)}`}
                  key={twin.id}
                  onClick={() => openTwin?.(twin.hive_id)}
                >
                  <span className="dashboard-priority-mark"><Cube size={18} /></span>
                  <span className="dashboard-priority-copy">
                    <strong>{twin.hive_name || `Ruche ${twin.hive_id}`}</strong>
                    <small>{twin.beekeeper_name || "Apiculteur non associé"}</small>
                    <em>{dashboardPrimaryReason(twin, decisions)}</em>
                    <small>{dashboardPrimarySignal(twin)}</small>
                  </span>
                  <span className="dashboard-priority-meta">
                    <Badge tone={tone(twin.global_severity)}>{dashboardSeverityLabel(twin.global_severity)}</Badge>
                    <small className={freshness.tone}>Observation {freshness.label}</small>
                  </span>
                  <ArrowRight size={17} />
                </button>
              );
            })}
            {!data.loading && filteredPriorities.length === 0 && (
              <div className="dashboard-empty">Aucune priorité pour ce filtre.</div>
            )}
          </div>
        </section>

      </div>

      <div className="supervisor-dashboard-lower single-panel">
        <section className="panel dashboard-decisions-panel">
          <div className="panel-head">
            <div>
              <ListChecks size={18} />
              <div>
                <span className="section-kicker">DÉCISIONS RÉCENTES</span>
                <strong>Justification opérationnelle</strong>
              </div>
            </div>
            <button type="button" className="text-btn" onClick={() => go?.("decisions")}>Centre de décisions <ArrowRight size={14} /></button>
          </div>
          <div className="dashboard-decision-table">
            {decisions.slice(0, 5).map((decision) => (
              <button type="button" key={decision.id} onClick={() => decision.source_event_id ? openEvent?.(decision.source_event_id) : openTwin?.(decision.hive_id)}>
                <time>{date(decision.evaluated_at)}</time>
                <span><strong>{decision.hive_name || "Ruche"}</strong><small>{Array.isArray(decision.primary_reasons) ? decision.primary_reasons[0]?.replaceAll("_", " ") : decision.primary_reasons || "Décision enregistrée"}</small></span>
                <Badge tone={tone(decision.global_severity)}>{decision.global_severity || "NORMAL"}</Badge>
                <ArrowRight size={15} />
              </button>
            ))}
            {!data.loading && decisions.length === 0 && <div className="dashboard-empty">Aucune décision récente.</div>}
          </div>
        </section>

      </div>

    </section>
  );
}

function annotationDate(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function optionLabel(options, value) {
  return options.find(([key]) => key === value)?.[1] || value;
}

function biologicalRecordTime(record) {
  return record?.ts || record?.observed_at || record?.received_at || record?.created_at || null;
}

function filterBiologicalMeasurements(measurements, period) {
  const ordered = [...(measurements || [])]
    .filter((measurement) => Number.isFinite(new Date(biologicalRecordTime(measurement)).getTime()))
    .sort((left, right) => new Date(biologicalRecordTime(left)) - new Date(biologicalRecordTime(right)));
  if (period === "ALL" || !ordered.length) return ordered;
  const duration = period === "1H" ? 60 * 60 * 1000 : period === "24H" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const latest = new Date(biologicalRecordTime(ordered.at(-1))).getTime();
  return ordered.filter((measurement) => new Date(biologicalRecordTime(measurement)).getTime() >= latest - duration);
}

function biologicalReplayDetail(measurement) {
  return BIOLOGICAL_SCENE_METRICS
    .filter((metric) => measurement?.[metric.field] !== null && measurement?.[metric.field] !== undefined)
    .map((metric) => `${metric.label} : ${formatBiologicalValue(measurement[metric.field], metric)}`)
    .join(" · ");
}

function playbackStateLabel(value) {
  const severity = String(value || "UNKNOWN").toUpperCase();
  if (severity === "CRITICAL") return "CRITIQUE";
  if (severity === "WARNING" || severity === "DEGRADED") return "À SUIVRE";
  if (severity === "NORMAL") return "NORMAL";
  return "INDISPONIBLE";
}

function playbackPrimarySignal(signals = []) {
  const ranked = [...signals].sort((left, right) =>
    (SEVERITY_PRIORITY[right.local_severity] || 0) -
    (SEVERITY_PRIORITY[left.local_severity] || 0)
  );
  const signal = ranked[0];
  if (!signal || signal.local_severity === "NORMAL") return null;
  return signal;
}

function buildBiologicalReplayFrames(measurements = []) {
  return measurements.map((measurement, index) => {
    const signals = biologicalSceneSensors(measurement, null);
    const severity = biologicalSceneSeverity(signals);
    const primarySignal = playbackPrimarySignal(signals);
    return {
      id: `biological-${measurement?.id || index}-${biologicalRecordTime(measurement) || "unknown"}`,
      timestamp: biologicalRecordTime(measurement),
      title: playbackStateLabel(severity),
      detail: biologicalReplayDetail(measurement) || "Lecture biologique conservée sans mesure exploitable.",
      severity,
      primaryCause: primarySignal
        ? `${primarySignal.label} · ${primarySignal.renderedValue}`
        : "Aucune raison",
      primarySignalType: primarySignal?.signal_type || null,
      signals,
      measurement,
      kind: "biological",
    };
  });
}

function buildReplayTransitions(frames = []) {
  const transitions = [];
  frames.forEach((frame, sourceIndex) => {
    const previous = frames[sourceIndex - 1];
    if (!previous || previous.severity !== frame.severity) {
      transitions.push({
        ...frame,
        sourceIndex,
        previousSeverity: previous?.severity || null,
      });
    }
  });
  return transitions;
}

function replayDurationLabel(milliseconds, bounded = true) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "Non disponible";
  if (!bounded && milliseconds === 0) return "Non bornée";
  if (milliseconds < 60_000) return `${Math.max(1, Math.round(milliseconds / 1000))} s`;
  const totalMinutes = Math.round(milliseconds / 60_000);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

function buildReplayFrameMeta(frames = [], index = 0) {
  const frame = frames[index];
  if (!frame) return null;
  let segmentStart = index;
  while (segmentStart > 0 && frames[segmentStart - 1]?.severity === frame.severity) {
    segmentStart -= 1;
  }
  let segmentEnd = index;
  while (segmentEnd + 1 < frames.length && frames[segmentEnd + 1]?.severity === frame.severity) {
    segmentEnd += 1;
  }
  const previousSeverity = segmentStart > 0 ? frames[segmentStart - 1]?.severity : null;
  const startTime = new Date(frames[segmentStart]?.timestamp).getTime();
  const endFrame = frames[segmentEnd + 1] || frames[segmentEnd];
  const endTime = new Date(endFrame?.timestamp).getTime();
  const bounded = segmentEnd + 1 < frames.length;
  const durationMs = Number.isFinite(startTime) && Number.isFinite(endTime)
    ? Math.max(0, endTime - startTime)
    : NaN;
  const knownDuration = replayDurationLabel(durationMs, true);
  return {
    transitionLabel: previousSeverity
      ? `${playbackStateLabel(previousSeverity)} → ${playbackStateLabel(frame.severity)}`
      : "Début de période",
    durationLabel: bounded
      ? knownDuration
      : durationMs > 0
        ? `${knownDuration} jusqu'à la dernière lecture`
        : "En cours à la fin de la période",
    bounded,
  };
}

function buildReplayPeriodSummary(frames = []) {
  if (!frames.length) return null;
  const durationBySeverity = { NORMAL: 0, DEGRADED: 0, WARNING: 0, CRITICAL: 0 };
  const criticalCauses = new Map();
  let returnToNormalCount = 0;
  let transitionCount = 0;

  for (let index = 0; index < frames.length - 1; index += 1) {
    const frame = frames[index];
    const next = frames[index + 1];
    const from = new Date(frame.timestamp).getTime();
    const to = new Date(next.timestamp).getTime();
    const delta = Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, to - from) : 0;
    durationBySeverity[frame.severity] = (durationBySeverity[frame.severity] || 0) + delta;

    if (frame.severity === "CRITICAL") {
      const cause = frame.primaryCause || "Cause critique non précisée";
      criticalCauses.set(cause, (criticalCauses.get(cause) || 0) + delta);
    }

    if (frame.severity !== next.severity) {
      transitionCount += 1;
      if (next.severity === "NORMAL" && frame.severity !== "NORMAL") {
        returnToNormalCount += 1;
      }
    }
  }

  const lastCritical = frames.at(-1);
  if (lastCritical?.severity === "CRITICAL") {
    const cause = lastCritical.primaryCause || "Cause critique non précisée";
    criticalCauses.set(cause, (criticalCauses.get(cause) || 0) + 1);
  }

  const maxState = frames.reduce((result, frame) =>
    (SEVERITY_PRIORITY[frame.severity] || 0) > (SEVERITY_PRIORITY[result] || 0)
      ? frame.severity
      : result
  , "NORMAL");

  const mainCriticalCause = [...criticalCauses.entries()]
    .sort((left, right) => right[1] - left[1])[0]?.[0] || null;

  const first = frames[0];
  const last = frames.at(-1);
  const formatter = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const startDate = new Date(first.timestamp);
  const endDate = new Date(last.timestamp);
  const totalDuration = Object.values(durationBySeverity).reduce((sum, value) => sum + value, 0);
  const percent = (value) => totalDuration ? Math.round((value / totalDuration) * 100) : 0;

  return {
    initialState: first.severity,
    finalState: last.severity,
    maxState,
    transitionCount,
    criticalDurationLabel: replayDurationLabel(durationBySeverity.CRITICAL || 0),
    normalDurationLabel: replayDurationLabel(durationBySeverity.NORMAL || 0),
    normalDurationPercent: percent(durationBySeverity.NORMAL || 0),
    attentionDurationLabel: replayDurationLabel(
      (durationBySeverity.WARNING || 0) + (durationBySeverity.DEGRADED || 0)
    ),
    attentionDurationPercent: percent((durationBySeverity.WARNING || 0) + (durationBySeverity.DEGRADED || 0)),
    criticalDurationPercent: percent(durationBySeverity.CRITICAL || 0),
    returnToNormalCount,
    mainCriticalCause,
    observationCount: frames.length,
    periodStart: first.timestamp,
    periodEnd: last.timestamp,
    periodLabel: Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())
      ? "Période indisponible"
      : `${formatter.format(startDate)} → ${formatter.format(endDate)}`,
  };
}

function ReplayConsole({
  frames,
  index,
  playing,
  speed,
  onIndex,
  onPlaying,
  onSpeed,
  period = "ALL",
  onPeriodChange,
  onClose,
  compact = false,
}) {
  const frame = frames[index];
  if (!frame) return null;
  const previous = () => onIndex(Math.max(0, index - 1));
  const next = () => onIndex(Math.min(frames.length - 1, index + 1));

  return <section className={`twin-replay ${compact ? "compact" : ""}`}>
    <header>
      <div><span className="section-kicker">MODE REPLAY</span><h3>{frame.title}</h3><p>{date(frame.timestamp)} · {frame.detail}</p></div>
      <div className="replay-controls">
        <button type="button" className="icon-button" title="Étape précédente" aria-label="Étape précédente" disabled={index === 0} onClick={previous}><ArrowLeft/></button>
        <button type="button" className="replay-play" title={playing ? "Mettre en pause" : "Lire la séquence"} aria-label={playing ? "Mettre en pause" : "Lire la séquence"} onClick={() => onPlaying(!playing)}>{playing ? <Pause/> : <Play/>}</button>
        <button type="button" className="icon-button" title="Étape suivante" aria-label="Étape suivante" disabled={index === frames.length - 1} onClick={next}><CaretRight/></button>
        {onPeriodChange && <label>Période<select value={period} onChange={(event) => onPeriodChange(event.target.value)}><option value="1H">1 h</option><option value="24H">24 h</option><option value="7J">7 jours</option><option value="ALL">Historique</option></select></label>}
        <label>Vitesse<select value={speed} onChange={(event) => onSpeed(Number(event.target.value))}><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
        <button type="button" className="icon-button" title="Quitter le Replay" aria-label="Quitter le Replay" onClick={onClose}><X/></button>
      </div>
    </header>
    <div className="replay-timeline" style={{ "--replay-progress": `${frames.length > 1 ? (index / (frames.length - 1)) * 100 : 100}%` }}>
      <div className="replay-line"/>
      {frames.map((item, itemIndex) => <button type="button" className={`${itemIndex <= index ? "visited" : ""} ${itemIndex === index ? "active" : ""} ${tone(item.severity)}`} key={item.id} onClick={() => { onIndex(itemIndex); onPlaying(false); }}>
        <i/>
        <time>{date(item.timestamp)}</time>
        {!compact && <span>{item.title}</span>}
      </button>)}
    </div>
    <footer><Badge tone="normal">LECTURE BIOLOGIQUE</Badge><span>Lecture {index + 1} sur {frames.length}</span><small>Lecture historique uniquement, sans impact sur l'état opérationnel courant</small></footer>
  </section>;
}

function HiveAnnotations({ annotations, onAdd, error, compact = false }) {
  const visibleAnnotations = compact ? annotations.slice(0, 1) : annotations.slice(0, 3);
  return <section className={`hive-annotations ${compact ? "compact" : ""}`}>
    <div className="hive-annotations-head">
      <span><small>REMARQUES SUR LA RUCHE</small><b>{annotations.length} annotation{annotations.length > 1 ? "s" : ""}</b></span>
      <button type="button" className="btn secondary" onClick={onAdd}><NotePencil/> Ajouter une annotation</button>
    </div>
    {visibleAnnotations.length ? <div className="hive-annotation-list">{visibleAnnotations.map((annotation) => <article key={annotation.id}>
      <header><Badge tone={annotation.category === "ACTION_REQUISE" ? "warn" : "neutral"}>{optionLabel(ANNOTATION_CATEGORIES, annotation.category)}</Badge><time>{annotationDate(annotation.created_at)}</time></header>
      <p>{annotation.text}</p>
      <footer><span>{annotation.author}</span><span>{optionLabel(ANNOTATION_VISIBILITIES, annotation.visibility)}</span><b>{optionLabel(ANNOTATION_STATUSES, annotation.status)}</b></footer>
    </article>)}</div> : <p className="hive-annotation-empty">Aucune annotation humaine pour cette ruche.</p>}
    {error ? <small className="annotation-storage-note error">{error}</small> : !compact && <small className="annotation-storage-note">Conservation partagée dans I-BEE</small>}
  </section>;
}

function AnnotationDialog({ hiveName, author, onClose, onSave }) {
  const [draft, setDraft] = useState({
    category: "OBSERVATION",
    text: "",
    visibility: "APICULTEUR_SUPERVISEUR",
    status: "OUVERTE",
  });
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }));
  const submit = (event) => {
    event.preventDefault();
    if (!draft.text.trim()) return;
    onSave({
      ...draft,
      id: globalThis.crypto?.randomUUID?.() || `annotation-${Date.now()}`,
      hive_name: hiveName,
      author,
      text: draft.text.trim(),
      created_at: new Date().toISOString(),
    });
  };

  return <div className="annotation-dialog-backdrop" onMouseDown={onClose}>
    <section className="annotation-dialog" role="dialog" aria-modal="true" aria-labelledby="annotation-title" onMouseDown={(event) => event.stopPropagation()}>
      <header><div><span className="section-kicker">REMARQUE SUR LA RUCHE</span><h2 id="annotation-title">Ajouter une annotation</h2><p>Documenter une observation humaine sans modifier l’état calculé du Twin.</p></div><button type="button" className="icon-button" title="Fermer" aria-label="Fermer" onClick={onClose}><X/></button></header>
      <form onSubmit={submit}>
        <div className="annotation-identity"><span><small>Ruche concernée</small><b>{hiveName}</b></span><span><small>Auteur</small><b>{author}</b></span><span><small>Date et heure</small><b>{annotationDate(new Date().toISOString())}</b></span></div>
        <div className="annotation-form-grid">
          <label>Catégorie<select value={draft.category} onChange={update("category")}>{ANNOTATION_CATEGORIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label>Visibilité<select value={draft.visibility} onChange={update("visibility")}>{ANNOTATION_VISIBILITIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label>Statut<select value={draft.status} onChange={update("status")}>{ANNOTATION_STATUSES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        </div>
        <label className="annotation-text">Texte<textarea rows="5" value={draft.text} onChange={update("text")} placeholder="Ex. Vérifier la fixation du support lors de la prochaine visite." autoFocus/></label>
        <footer><button type="button" className="btn secondary" onClick={onClose}>Annuler</button><button type="submit" className="btn primary" disabled={!draft.text.trim()}><NotePencil/> Enregistrer l’annotation</button></footer>
      </form>
    </section>
  </div>;
}

function EmptyOperationalState({ title, text }) {
  return <section className="panel operational-empty"><Cube size={32}/><h2>{title}</h2><p>{text}</p></section>;
}

function uniqueOperationalTwins(twins) {
  const byHive = new Map();
  for (const twin of twins || []) {
    const key = twin.hive_id || twin.id;
    if (!key) continue;
    const previous = byHive.get(key);
    const revision = Number(twin.revision || 0);
    const previousRevision = Number(previous?.revision || 0);
    const hasNewerProjection = timestamp(twin.last_projected_at) > timestamp(previous?.last_projected_at);
    if (!previous || revision > previousRevision || (revision === previousRevision && hasNewerProjection)) {
      byHive.set(key, twin);
    }
  }
  return [...byHive.values()];
}


function escapeTwinReportValue(value) {
  return String(value ?? "—")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function generateTwinStateReport({ twin, activeSignal, displayedSeverity, replayFrame }) {
  const reportWindow = window.open("", "_blank", "width=1080,height=860");
  if (!reportWindow) return;
  reportWindow.opener = null;

  const signalRows = (twin.signals || []).map((signal) => {
    const replayedSignal = replayFrame?.signals?.[signal.signal_type];
    const currentValue = replayedSignal?.value ?? signal.current_state ?? "—";
    const severity = replayedSignal?.severity || signal.local_severity || "NORMAL";
    return `
      <tr>
        <td>${escapeTwinReportValue(SIGNAL_LABELS[signal.signal_type] || signal.signal_type)}</td>
        <td>${escapeTwinReportValue(currentValue)}</td>
        <td>${escapeTwinReportValue(signal.acquisition_status || "—")}</td>
        <td><span class="severity ${escapeTwinReportValue(String(severity).toLowerCase())}">${escapeTwinReportValue(severity)}</span></td>
      </tr>`;
  }).join("");

  const generationDate = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  reportWindow.document.write(`<!doctype html>
  <html lang="fr">
    <head>
      <meta charset="utf-8" />
      <title>Rapport d'état — ${escapeTwinReportValue(twin.hive_name)}</title>
      <style>
        *{box-sizing:border-box}body{margin:0;padding:28px;background:#f4f7f5;color:#1c3049;font-family:Arial,Helvetica,sans-serif}.report{max-width:980px;margin:0 auto;padding:30px;border:1px solid #dce6e0;border-radius:22px;background:#fff;box-shadow:0 18px 54px rgba(25,45,35,.09)}.brand{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:20px;border-bottom:1px solid #e6ede9}.mark{display:grid;width:44px;height:44px;place-items:center;border-radius:14px;background:#f59a00;color:#fff;font-size:22px;font-weight:800}.identity{display:flex;align-items:center;gap:13px}.eyebrow{display:block;color:#e88700;font-size:10px;font-weight:900;letter-spacing:.16em}.identity h1{margin:5px 0 0;font-size:28px}.generated{text-align:right;color:#758598;font-size:12px}.generated b{display:block;margin-top:4px;color:#2a4059}.summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:24px 0}.summary article{padding:15px;border:1px solid #e1e9e4;border-radius:15px;background:#fafcfb}.summary small{display:block;color:#8796a5;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}.summary b{display:block;margin-top:8px;color:#213850;font-size:18px}.selected{margin:0 0 22px;padding:16px;border:1px solid #dce9df;border-left:4px solid #27a360;border-radius:15px;background:#f5fbf7}.selected small{color:#738899;font-size:10px;text-transform:uppercase;letter-spacing:.08em}.selected b{display:block;margin:6px 0 3px;font-size:16px}.selected span{color:#65798b;font-size:12px}h2{margin:24px 0 10px;font-size:17px}table{width:100%;border-collapse:collapse;border:1px solid #e3ebe6;border-radius:14px;overflow:hidden}th,td{padding:12px 13px;border-bottom:1px solid #e8efeb;text-align:left;font-size:12px}th{background:#f7faf8;color:#607386;font-size:10px;text-transform:uppercase;letter-spacing:.08em}.severity{display:inline-flex;padding:4px 7px;border-radius:999px;background:#e9f7ee;color:#16834a;font-size:9px;font-weight:900}.severity.warning,.severity.degraded{background:#fff3da;color:#b16b00}.severity.critical{background:#ffeded;color:#d03d43}.disclaimer{margin-top:20px;padding:14px 16px;border-radius:14px;background:#f7f9f8;color:#647587;font-size:11px;line-height:1.55}@media print{body{padding:0;background:#fff}.report{max-width:none;border:0;border-radius:0;box-shadow:none}}
      </style>
    </head>
    <body>
      <main class="report">
        <header class="brand">
          <div class="identity"><span class="mark">I</span><div><span class="eyebrow">I-BEE · RAPPORT D'ÉTAT OPÉRATIONNEL</span><h1>${escapeTwinReportValue(twin.hive_name)}</h1></div></div>
          <div class="generated">Généré le<b>${escapeTwinReportValue(generationDate)}</b></div>
        </header>
        <section class="summary">
          <article><small>État global</small><b>${escapeTwinReportValue(displayedSeverity)}</b></article>
          <article><small>Observation</small><b>${escapeTwinReportValue(date(replayFrame?.timestamp || twin.last_observed_at))}</b></article>
          <article><small>Révision</small><b>${escapeTwinReportValue(twin.revision)}</b></article>
          <article><small>Politique</small><b>${escapeTwinReportValue(twin.policy_version)}</b></article>
        </section>
        <section class="selected"><small>Signal sélectionné</small><b>${escapeTwinReportValue(SIGNAL_LABELS[activeSignal?.signal_type] || activeSignal?.signal_type || "—")}</b><span>${escapeTwinReportValue(activeSignal?.current_state)} · ${escapeTwinReportValue(activeSignal?.local_severity || displayedSeverity)}</span></section>
        <h2>État détaillé des signaux</h2>
        <table><thead><tr><th>Signal</th><th>Valeur</th><th>Acquisition</th><th>Sévérité</th></tr></thead><tbody>${signalRows}</tbody></table>
        <p class="disclaimer">Ce rapport constitue un instantané horodaté de l’état observable de la ruche. Il sert à la supervision et à la traçabilité et ne remplace pas une vérification terrain.</p>
      </main>
      <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),180));</script>
    </body>
  </html>`);
  reportWindow.document.close();
}

function buildSimulationProjection({ payload, result }) {
  const measurements = payload?.measurements || {};
  const observedAt = payload?.event?.observedAt || new Date().toISOString();
  return {
    measurement: {
      id: `simulation-${result?.simulationId || Date.now()}`,
      ts: observedAt,
      observed_at: observedAt,
      received_at: observedAt,
      temperature_c: measurements.temperatureCelsius ?? null,
      humidity_pct: measurements.relativeHumidity ?? null,
      weight_kg: measurements.weightKg ?? null,
      battery_v: measurements.batteryVoltage ?? null,
      sound_level: measurements.soundLevelDb ?? null,
      door_open: measurements.doorOpen === true,
      source: "SIMULATOR",
      simulation: true,
    },
    result,
    payload,
    completedAt: new Date().toISOString(),
  };
}
export function FleetTwinDrilldown({
  twin,
  onActionsReady,
  annotationSlot = null,
  onAddAnnotation = null,
  comparisonTwins = [],
  onOpenSimulation = null,
}) {
  const [biologicalMeasurement, setBiologicalMeasurement] = useState(null);
  const [biologicalHistory, setBiologicalHistory] = useState([]);
  const [biologicalInsight, setBiologicalInsight] = useState(null);
  const [simulationProjection, setSimulationProjection] = useState(null);

  const [selectedSignal, setSelectedSignal] =
    useState(operational ? "LID_CLOSED" : "BIO_TEMPERATURE");

  const [signalsCollapsed, setSignalsCollapsed] = useState(
    () =>
      localStorage.getItem("ibee.twin-signals.collapsed") === "true"
  );

  const [signalsWidth, setSignalsWidth] = useState(() => {
    const savedWidth = Number(
      localStorage.getItem("ibee.twin-signals.width")
    );

    return Number.isFinite(savedWidth) && savedWidth >= 310
      ? Math.min(savedWidth, 460)
      : 324;
  });

  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayPeriod, setReplayPeriod] = useState("ALL");

  // AJOUTER ICI — UNE SEULE FOIS
  const [leftPanelView, setLeftPanelView] = useState("tools");

  const [sceneExpanded, setSceneExpanded] = useState(false);

  const signalsResizeRef = useRef(null);

  const replayFrames = useMemo(() => operational
    ? buildOperationalReplayFrames(twin)
    : buildBiologicalReplayFrames(filterBiologicalMeasurements(biologicalHistory, replayPeriod)),
  [biologicalHistory, replayPeriod, twin]);
  const replayTransitions = useMemo(
    () => buildReplayTransitions(replayFrames),
    [replayFrames],
  );
  const replaySummary = useMemo(
    () => buildReplayPeriodSummary(replayFrames),
    [replayFrames],
  );
  const replayFrame = replayOpen ? replayFrames[replayIndex] : null;
  const replayFrameMeta = useMemo(
    () => replayOpen ? buildReplayFrameMeta(replayFrames, replayIndex) : null,
    [replayFrames, replayIndex, replayOpen],
  );
  const displayedBiologicalMeasurement = simulationProjection?.measurement || (replayOpen
    ? replayFrame?.measurement || biologicalMeasurement
    : biologicalMeasurement);
  const biologicalSignals = biologicalSceneSensors(
    displayedBiologicalMeasurement,
    replayOpen || simulationProjection ? null : biologicalInsight,
  );
  const operationalSignals = (twin.signals || []).map((signal) => ({
    ...signal,
    scene_state: String(signal.local_severity || "NORMAL").toLowerCase(),
  }));
  const sceneSignals = operational
    ? (replayFrame?.signals || operationalSignals).map((signal) => ({
      ...signal,
      scene_state: String(signal.local_severity || "NORMAL").toLowerCase(),
    }))
    : biologicalSignals;
  const activeSignal = sceneSignals.find((signal) => signal.signal_type === selectedSignal) || sceneSignals[0];
  const sensorStates = Object.fromEntries(sceneSignals.map((signal) => [signal.signal_type, {
    state: signal.scene_state,
  }]));
  const displayedSeverity = operational ? (replayFrame?.severity || twin.global_severity) : biologicalSceneSeverity(biologicalSignals);

  useEffect(() => {
    setSelectedSignal(operational ? "LID_CLOSED" : "BIO_TEMPERATURE");
    setBiologicalMeasurement(null);
    setBiologicalHistory([]);
    setBiologicalInsight(null);
    setSimulationProjection(null);
    setReplayOpen(false);
    setReplayPlaying(false);
    setReplayIndex(0);
    setLeftPanelView("tools");
  }, [twin.hive_id]);

  useEffect(() => {
    setReplayIndex((current) => Math.min(current, Math.max(replayFrames.length - 1, 0)));
  }, [replayFrames.length]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-signals.collapsed", String(signalsCollapsed));
  }, [signalsCollapsed]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-signals.width", String(signalsWidth));
  }, [signalsWidth]);

  useEffect(() => {
    if (!replayOpen || !replayPlaying || replayFrames.length < 2) return undefined;
    const timer = window.setInterval(
      () => setReplayIndex((current) => (current + 1) % replayFrames.length),
      1400 / replaySpeed,
    );
    return () => window.clearInterval(timer);
  }, [replayOpen, replayPlaying, replayFrames.length, replaySpeed]);

  useEffect(() => {
    const onPointerMove = (event) => {
      const session = signalsResizeRef.current;
      if (!session) return;
      const nextWidth = Math.max(300, Math.min(460, session.width + event.clientX - session.x));
      setSignalsWidth(nextWidth);
    };

    const stopResize = () => {
      if (!signalsResizeRef.current) return;
      signalsResizeRef.current = null;
      document.body.classList.remove("fleet-panel-is-resizing");
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
      document.body.classList.remove("fleet-panel-is-resizing");
    };
  }, []);

  const beginSignalsResize = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    signalsResizeRef.current = { x: event.clientX, width: signalsWidth };
    document.body.classList.add("fleet-panel-is-resizing");
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const resizeSignalsWithKeyboard = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 14 : -14;
    setSignalsWidth((current) => Math.max(300, Math.min(460, current + delta)));
  };

  useEffect(() => {
    onActionsReady?.({
      replayOpen,
      canReplay: replayFrames.length > 0,
      toggleReplay: () => {
        if (replayOpen) {
          setReplayOpen(false);
          setReplayPlaying(false);
          setLeftPanelView("tools");
          return;
        }
        setReplayIndex(0);
        setReplayPlaying(false);
        setReplayOpen(true);
        setLeftPanelView("playback");
      },
      closeReplay: () => {
        setReplayOpen(false);
        setReplayPlaying(false);
        setLeftPanelView("tools");
      },
      generateReport: () => generateTwinStateReport({
        twin,
        activeSignal,
        displayedSeverity,
        replayFrame,
      }),
    });
  }, [
    activeSignal,
    displayedSeverity,
    onActionsReady,
    replayFrame,
    replayFrames.length,
    replayOpen,
    twin,
  ]);

  useEffect(() => () => onActionsReady?.(null), [onActionsReady]);

  return <section
    className={`fleet-twin-drilldown ${signalsCollapsed ? "signals-collapsed" : ""} ${sceneExpanded ? "scene-expanded" : ""} ${replayOpen ? "playback-mode" : ""}` }
    style={{ "--twin-signals-width": `${signalsWidth}px` }}
    aria-label={`Twin détaillé de ${twin.hive_name}`}
  >
    <aside className="fleet-twin-signals">
  {signalsCollapsed ? (
    <div className="fleet-twin-signals-rail">
      <button
        type="button"
        onClick={() => setSignalsCollapsed(false)}
        aria-label="Développer la boîte à outils"
        title="Développer la boîte à outils"
      >
        <ChevronRight size={18} />
      </button>

      <BrainCircuit size={20} />
      <b>5</b>
      <span>Outils</span>
    </div>
  ) : (
    <>
      <header className="fleet-twin-signals-head">
        <span className="fleet-twin-signals-icon">
          <BrainCircuit size={19} />
        </span>

        <div>
          <span className="section-kicker">EXPLORATION</span>
          <h2>{twin.hive_name}</h2>
        </div>

        <div className="fleet-twin-panel-actions">
          <button
            type="button"
            onClick={() => setSignalsWidth(324)}
            aria-label="Réinitialiser la largeur"
            title="Réinitialiser la largeur"
          >
            <RotateCcw size={15} />
          </button>

          <button
            type="button"
            onClick={() => setSignalsCollapsed(true)}
            aria-label="Réduire la boîte à outils"
            title="Réduire le panneau"
          >
            <ChevronLeft size={17} />
          </button>
        </div>
      </header>

      <div className="fleet-twin-signals-scroll">
        <div
          key={leftPanelView}
          className="fleet-left-view-transition"
        >
          {leftPanelView === "tools" ? (
            <OperationalTwinToolbox
              twin={twin}
              operational={operational}

              onBiologicalSnapshot={
                setBiologicalMeasurement
              }

              onBiologicalHistory={
                setBiologicalHistory
              }

              onBiologicalInsight={
                setBiologicalInsight
              }

              onOpenMessaging={() => {
                setLeftPanelView("messages");
              }}

              onOpenPlayback={() => {
                if (!replayFrames.length) return;

                setReplayIndex(0);
                setReplayPlaying(false);
                setReplayOpen(true);
                setLeftPanelView("playback");
              }}

              onOpenSimulation={() => {
                setLeftPanelView("simulation");
              }}

              onSelectBiologicalHistory={(
                measurement,
                field
              ) => {
                const metric =
                  BIOLOGICAL_SCENE_METRICS.find(
                    (item) =>
                      item.field === field
                  );

                if (metric) {
                  setSelectedSignal(
                    metric.signal_type
                  );
                }

                const measurementTime =
                  biologicalRecordTime(
                    measurement
                  );

                const frameIndex =
                  replayFrames.findIndex(
                    (frame) =>
                      (
                        measurement?.id &&
                        frame.measurement?.id ===
                          measurement.id
                      ) ||
                      (
                        !measurement?.id &&
                        biologicalRecordTime(
                          frame.measurement
                        ) === measurementTime
                      )
                  );

                if (frameIndex >= 0) {
                  setReplayIndex(frameIndex);
                  setReplayPlaying(false);
                  setReplayOpen(true);
                  setLeftPanelView("playback");
                }
              }}
            />
          ) : leftPanelView === "playback" ? (
            <HivePlaybackWorkspace
              twin={twin}
              operational={operational}
              frame={replayFrame}
              frameMeta={replayFrameMeta}
              periodStart={replaySummary?.periodStart}
              periodEnd={replaySummary?.periodEnd}
              onBack={() => {
                setReplayOpen(false);
                setReplayPlaying(false);
                setLeftPanelView("tools");
              }}
              onOpenMessaging={() => {
                setReplayPlaying(false);
                setLeftPanelView("messages");
              }}
              onSelectSignal={(signalType) => {
                if (!signalType) return;
                setSelectedSignal(signalType);
              }}
            />
          ) : leftPanelView === "messages" ? (
            <HiveContextMessaging
              twin={twin}

              selectedSignal={
                activeSignal
              }

              signalCapturedAt={
                biologicalRecordTime(
                  displayedBiologicalMeasurement
                )
              }

              replayFrame={
                replayFrame
              }

              replayFrameMeta={
                replayFrameMeta
              }

              replayOpen={
                replayOpen
              }

              onBack={() => {
                setLeftPanelView(replayOpen ? "playback" : "tools");
              }}

              onOpenSignal={(signalType) => {
                if (!signalType) return;

                setSelectedSignal(
                  signalType
                );

                if (!replayOpen) {
                  setReplayPlaying(false);
                }
              }}

              onOpenPlayback={(
                capturedAt,
                frameId
              ) => {
                let frameIndex =
                  replayFrames.findIndex(
                    (frame) =>
                      frame.id === frameId
                  );

                if (
                  frameIndex < 0 &&
                  capturedAt
                ) {
                  const target =
                    new Date(
                      capturedAt
                    ).getTime();

                  frameIndex =
                    replayFrames.findIndex(
                      (frame) =>
                        new Date(
                          frame.timestamp
                        ).getTime() === target
                    );
                }

                if (frameIndex >= 0) {
                  setReplayIndex(
                    frameIndex
                  );

                  setReplayPlaying(
                    false
                  );

                  setReplayOpen(
                    true
                  );
                  setLeftPanelView("playback");
                }
              }}
            />
          ) : leftPanelView === "simulation" ? (
            <HiveSimulationWorkspace
              twin={twin}
              onSimulationComplete={({ payload, result }) => {
                if (payload?.simulationType !== "BIOLOGICAL") return;
                setSimulationProjection(buildSimulationProjection({ payload, result }));
                setReplayOpen(false);
                setReplayPlaying(false);
                setLeftPanelView("tools");
              }}
              onBack={() => {
                setLeftPanelView("tools");
              }}
            />
          ) : (
            <OperationalTwinToolbox
              twin={twin}

              onOpenMessaging={() => {
                setLeftPanelView("messages");
              }}

              onOpenPlayback={() => {
                if (!replayFrames.length) {
                  return;
                }

                setReplayIndex(0);
                setReplayPlaying(false);
                setReplayOpen(true);
                setLeftPanelView("playback");
              }}

              onOpenSimulation={() => {
                setLeftPanelView("simulation");
              }}
            />
          )}
        </div>
      </div>

      <button
        type="button"
        className="fleet-twin-signals-resizer"
        aria-label="Redimensionner la boîte à outils"
        title="Glisser pour redimensionner · Double-clic pour réinitialiser"
        onPointerDown={beginSignalsResize}
        onKeyDown={resizeSignalsWithKeyboard}
        onDoubleClick={() =>
          setSignalsWidth(324)
        }
      >
        <GripVertical size={16} />
      </button>
    </>
  )}
</aside>

    <section className="fleet-twin-unity-scene">      {simulationProjection ? <div className="fleet-twin-simulation-banner" role="status"><div><span><Flask size={14} /> MODE SIMULATION</span><b>Payload projeté dans la ruche</b><small>{date(simulationProjection.measurement.ts)} · les données de production restent inchangées</small></div><button type="button" onClick={() => setSimulationProjection(null)}><X size={15} /> Quitter</button></div> : null}
      <UnityOperationalTwinScene
        selectedSensor={activeSignal?.signal_type}
        health={String(displayedSeverity || "NORMAL").toLowerCase()}
        connectivity="online"
        sensorStates={sensorStates}
        onSelect={setSelectedSignal}
        onAddAnnotation={onAddAnnotation}
        mode={operational ? "operational" : "biological"}
      />
      {replayOpen ? (
        <>
          <span className="fleet-twin-playback-badge">
            <Clock size={14} /> PROJECTION HISTORIQUE
          </span>
          <div className="fleet-twin-replay">
            <AdvancedReplayConsole
              frames={replayFrames}
              transitions={replayTransitions}
              index={replayIndex}
              playing={replayPlaying}
              speed={replaySpeed}
              onIndex={setReplayIndex}
              onPlaying={setReplayPlaying}
              onSpeed={setReplaySpeed}
              period={replayPeriod}
              onPeriodChange={(period) => {
                setReplayPeriod(period);
                setReplayIndex(0);
                setReplayPlaying(false);
              }}
              onClose={() => {
                setReplayOpen(false);
                setReplayPlaying(false);
                setLeftPanelView("tools");
              }}
            />
          </div>
        </>
      ) : null}
      {!replayOpen && <>
        <p className="fleet-twin-hint">Glisser pour tourner · Molette pour zoomer · Cliquer un composant pour afficher son signal</p>
        <button
          type="button"
          className={`fleet-twin-scene-zoom-toggle ${sceneExpanded ? "active" : ""}`}
          onClick={() => setSceneExpanded((current) => !current)}
        >
          {sceneExpanded ? <ArrowsIn/> : <ArrowsOut/>}
          <span>{sceneExpanded ? "Vue standard" : "Agrandir la scène"}</span>
        </button>
      </>}
    </section>

    <aside className={`fleet-twin-biological-panel ${replayOpen ? "playback-mode" : ""}`} aria-label={replayOpen ? "Résumé de la période Playback" : operational ? "État courant des signaux" : "Observations biologiques"}>
      {replayOpen ? (
            <PlaybackPeriodSummary
              summary={replaySummary}
              transitions={replayTransitions}
              activeTimestamp={replayFrame?.timestamp}
              onSelectTransition={(transition) => {
                setReplayPlaying(false);
                setReplayIndex(transition.sourceIndex);
                if (transition.primarySignalType) setSelectedSignal(transition.primarySignalType);
              }}
            />
      ) : operational ? (
        <OperationalSignalPanel twin={twin} selectedSignal={selectedSignal} onSelect={setSelectedSignal} />
      ) : (
        <>
          <BiologicalObservationPanel
            hiveId={twin.hive_id}
            compact
            measurementOverride={simulationProjection?.measurement || displayedBiologicalMeasurement}
            sourceOverride={simulationProjection
              ? "Mode simulation"
              : `Dernière observation · #${displayedBiologicalMeasurement?.id || "—"}`}
          />
          <p className="fleet-twin-biological-note">Les repères colorés de la scène suivent les mesures biologiques de la dernière observation.</p>
        </>
      )}
    </aside>
  </section>;
}

export function OperationalPipelinePage({ data, go, openEvent }) {
  const [simulationRuns, setSimulationRuns] = useState([]);
  useEffect(() => {
    let active = true;
    getRecentSimulations({ limit: 6 }).then((payload) => { if (active) setSimulationRuns(payload.runs || []); }).catch(() => { if (active) setSimulationRuns([]); });
    return () => { active = false; };
  }, [data.refresh]);
  const summary = data.summary;
  const sourceStatuses = data.sources.map((source) => String(source.status || "").toUpperCase());
  const sourceFailed = sourceStatuses.some((status) => ["ERROR", "FAULT", "DISCONNECTED", "INACTIVE"].includes(status));
  const sourceReady = sourceStatuses.some((status) => ["ACTIVE", "CONFIGURED", "READY", "CONNECTED"].includes(status));
  const contractReady = data.contracts.some((contract) => String(contract.status || "").toUpperCase() === "ACTIVE");
  const adapterReady = sourceReady && data.sources.some((source) => Boolean(source.adapter));
  const dashboardReady = Boolean(summary) && !data.error;
  const decisionReady = dashboardReady && Number(summary?.decisions_total || 0) > 0;
  const twinReady = dashboardReady && Number(summary?.twins_total || 0) > 0;
  const stageState = (ready, failed = false) => {
    if (data.error || failed) return "error";
    if (ready) return "connected";
    return "waiting";
  };
  const stages = [
    { number: "1", title: "Sources IoT", detail: "ChirpStack · TTN", status: sourceReady ? "Connectées" : "En attente", state: stageState(sourceReady, sourceFailed), image: sourceAsset, imageClass: "source" },
    { number: "2", title: "Contrat", detail: "Structure technique", status: contractReady ? "Contrat actif" : "En attente", state: stageState(contractReady), image: contractAsset, imageClass: "contract" },
    { number: "3", title: "Adapter", detail: "Commande canonique", status: adapterReady ? "Normalisé" : "En attente", state: stageState(adapterReady), image: adapterAsset, imageClass: "adapter" },
    { number: "4", title: "Contrôles", detail: "Identité · temps", status: dashboardReady ? "Vérifié" : "En attente", state: stageState(dashboardReady), image: controlAsset, imageClass: "control" },
    { number: "5", title: "Décision", detail: "Politiques DMN", status: decisionReady ? "Évalué" : "En attente", state: stageState(decisionReady), image: decisionAsset, imageClass: "decision" },
    { number: "6", title: "Operational Twin", detail: "État fiable courant", status: twinReady ? "Synchronisé" : "En attente", state: stageState(twinReady), image: twinAsset, imageClass: "twin" },
  ];
  const routes = stages.slice(1).map((stage, index) => ({
    state: stage.state,
    from: stages[index].title,
    to: stage.title,
    status: stage.state === "connected" ? "Transmission active" : stage.state === "error" ? "Liaison interrompue" : "En attente de données",
  }));
  return <>
    <PageHeader eyebrow="SUPERVISION OPERATIONNELLE" title="Pipeline IoT" subtitle="Une observation ne met à jour la ruche qu'après contrôle, décision et projection." actions={<button className="btn secondary" onClick={data.refresh}><Pulse/> Actualiser</button>}/>
    <div className="metric-row operational-metrics">
      <Metric icon={Broadcast} label="Décisions projetées" value={summary?.decisions_total ?? "—"} sub="Observations fiables" tone="green"/>
      <Metric icon={Cube} label="Twins opérationnels" value={summary?.twins_total ?? "—"} sub="Etats courants" tone="purple"/>
      <Metric icon={WarningCircle} label="Incidents visibles" value={summary?.incidents_open ?? "—"} sub="Warning et Critical" tone="orange"/>
      <Metric icon={ShieldCheck} label="Etats normaux" value={summary?.normal ?? "—"} sub="Ruches conformes" tone="green"/>
    </div>
    <section className="panel operational-pipeline-map">
      <div className="panel-head"><div><span className="section-kicker">PARCOURS DE CONFIANCE</span><span className={`live-dot ${data.error ? "error" : data.loading ? "waiting" : ""}`}>{data.error ? "Flux indisponible" : data.loading ? "Connexion…" : "Flux connecté"}</span></div><button className="text-btn" onClick={() => go("event")}>Voir un evenement <CaretRight/></button></div>
      <div className="operational-network" style={{ "--route-mask": `url("${routeLineAsset}")` }}>
        {stages.map((stage, index) => <article className={`operational-visual-step stage-${index + 1} ${stage.state}`} key={stage.title}>
            <span className="operational-visual-number">{stage.number}</span>
            <div className={`operational-visual-media ${stage.imageClass}`}>
              <img src={stage.image} alt="" aria-hidden="true"/>
            </div>
            <strong>{stage.title}</strong>
            <small>{stage.detail}</small>
            <em><i/>{stage.status}</em>
          </article>)}
        {routes.map((route, index) => <button
          type="button"
          className={`operational-route route-${index + 1} ${route.state}`}
          key={`${route.from}-${route.to}`}
          aria-label={`${route.from} vers ${route.to} : ${route.status}`}
        >
          <span className="operational-route-shape" aria-hidden="true"/>
          <i className="operational-route-pulse" aria-hidden="true"/>
          <span className="operational-route-details"><b>{route.from} → {route.to}</b><small>{route.status}</small></span>
        </button>)}
      </div>
      <div className="operational-outcome-row"><span className="ok">NORMAL → Twin mis a jour</span><span className="warn">WARNING → Etat a surveiller</span><span className="bad">CRITICAL → Incident technique</span></div>
    </section>
    <section className="panel operational-event-stream">
      <div className="panel-head">
        <div><span className="section-kicker">EVENEMENTS OPERATIONNELS RECENTS</span><span className="event-stream-count">{Math.min(data.events.length, 8)} affichés</span></div>
        <button className="text-btn" onClick={() => go("incidents")}>Ouvrir les incidents <CaretRight/></button>
      </div>
      <div className="event-stream-head" aria-hidden="true"><span/><span>Décision</span><span>Événement</span><span>Contexte opérationnel</span><span>Projection</span><span/></div>
      {data.events.length ? data.events.slice(0, 8).map((event, index) => <button className="operational-event-row" key={event.id} onClick={() => openEvent(event.source_event_id)}>
        <span className={`event-stream-node ${tone(event.severity)}`}><i/>{String(index + 1).padStart(2, "0")}</span>
        <span className="event-stream-decision"><Badge tone={tone(event.severity)}>{event.severity}</Badge><small>{event.reason_codes?.[0] || "Décision fiable"}</small></span>
        <span className="event-stream-identity"><b>{event.event_type.replaceAll("_", " ")}</b><code>{event.source_event_id}</code></span>
        <span className="event-stream-context"><b>{event.hive_name || "Ruche non résolue"}</b><small>{SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"}</small></span>
        <time dateTime={event.projected_at || undefined}><Clock/>{date(event.projected_at)}</time>
        <CaretRight/>
      </button>) : <EmptyOperationalState title="Aucun evenement operationnel" text="La premiere observation fiable creera le Twin et ses signaux TOR."/>}
    </section>
    <section className="panel operational-event-stream">
      <div className="panel-head"><div><span className="section-kicker">LABORATOIRE BIOLOGIQUE</span><span className="event-stream-count">{simulationRuns.length} exécution(s) auditées</span></div><button className="text-btn" onClick={() => go("simulation")}>Ouvrir le laboratoire <CaretRight/></button></div>
      {simulationRuns.length ? simulationRuns.map((run) => <article className="operational-event-row" key={run.simulationId}>
        <span className="event-stream-node purple"><i/>SIM</span><span className="event-stream-decision"><Badge tone={tone(run.decision?.globalSeverity)}>{run.decision?.globalSeverity || "NORMAL"}</Badge><small>{run.source}</small></span><span className="event-stream-identity"><b>{run.scenarioId || "Configuration manuelle"}</b><code>{run.correlationId}</code></span><span className="event-stream-context"><b>{run.hiveName || "Ruche simulée"}</b><small>Contrat biologique v1.0.0</small></span><time><Clock/>{date(run.createdAt)}</time><CaretRight/>
      </article>) : <EmptyOperationalState title="Aucune simulation biologique" text="Les exécutions du laboratoire apparaîtront ici avec la source SIMULATOR."/>}
    </section>
  </>;
}

export function OperationalEventPage({ data, selectedEventId, go }) {
  const event = data.events.find((item) => item.source_event_id === selectedEventId) || data.events[0];
  const decision = data.decisions.find((item) => item.source_event_id === event?.source_event_id);
  const hasOperationalDeviation = ["DEGRADED", "WARNING", "CRITICAL"].includes(String(event?.severity || "").toUpperCase());
  const problemStage = hasOperationalDeviation ? 5 : -1;
  const [stageSelection, setStageSelection] = useState({ eventId: null, index: 0 });
  const [copied, setCopied] = useState(false);
  const selectedStage = stageSelection.eventId === event?.source_event_id
    ? stageSelection.index
    : problemStage >= 0 ? problemStage : 0;

  if (!event) {
    return <><PageHeader eyebrow="TRACE OPÉRATIONNELLE" title="Détail d’un événement" subtitle="Lecture de la preuve de traitement."/><EmptyOperationalState title="Aucun événement disponible" text="Le détail apparaîtra après la première projection opérationnelle."/></>;
  }

  const contract = data.contracts[0];
  const stages = [
    { title: "Réception", component: "Transport entrant", icon: Broadcast, summary: "Événement remis à l’orchestrateur", facts: [["Identité source", event.source_event_id], ["Projection observée", date(event.projected_at)]] },
    { title: "Contrat", component: "SourceContractValidator", icon: ShieldCheck, summary: "Structure opérationnelle reconnue", facts: [["Contrat", contract?.id || "ibee-operational-sensor-payload-v1"], ["Version", contract?.version || "1.0.0"]] },
    { title: "Adaptation", component: "OperationalAdapter", icon: SlidersHorizontal, summary: "Format externe transformé en commande canonique", facts: [["Sortie", "OperationalObservationCommand"], ["Signal transporté", event.signal_type || "État global"]] },
    { title: "Contexte", component: "Identité et temporalité", icon: Clock, summary: "Ruche, équipement et ordre de l’observation résolus", facts: [["Ruche", event.hive_name || "Non résolue"], ["Observé à", date(event.observed_at)]] },
    { title: "Admissibilité", component: "SignalAdmissibilityService", icon: ListChecks, summary: "Le signal est exploitable par les politiques", facts: [["Signal", SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"], ["Valeur reçue", event.new_value ?? "—"]] },
    { title: "Décision", component: "OperationalDecisionEngine", icon: decisionAsset, isImage: true, summary: hasOperationalDeviation ? "Écart opérationnel détecté à cette étape" : "Aucune anomalie opérationnelle", facts: [["Sévérité", event.severity], ["Raison", event.reason_codes?.join(" · ") || "Aucune raison bloquante"]] },
    { title: "Projection", component: "OperationalTwinProjectionService", icon: Cube, summary: "Nouvel état fiable persisté dans le Twin", facts: [["Événement Twin", event.event_type.replaceAll("_", " ")], ["Projeté à", date(event.projected_at)]] },
  ];
  const activeStage = stages[selectedStage];
  const localDecisions = Object.entries(decision?.local_decisions || {});
  const processingDuration = durationLabel(event.observed_at, event.projected_at);
  const goToStage = (index) => setStageSelection({ eventId: event.source_event_id, index: Math.max(0, Math.min(stages.length - 1, index)) });
  const copyEventId = async () => {
    const success = await copyText(event.source_event_id);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  };
  const downloadProof = () => {
    const report = [
      "I-BEE — Preuve de traitement d’un événement IoT",
      `Événement : ${event.source_event_id}`,
      `Ruche : ${event.hive_name || "—"}`,
      `Type : ${event.event_type || "—"}`,
      `Signal : ${SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"}`,
      `Sévérité : ${event.severity || "—"}`,
      `Observé à : ${event.observed_at || "—"}`,
      `Projeté à : ${event.projected_at || "—"}`,
      `Durée de traitement : ${processingDuration}`,
      `Valeur précédente : ${String(event.previous_value ?? "—")}`,
      `Nouvelle valeur : ${String(event.new_value ?? "—")}`,
      `Raisons : ${(event.reason_codes || []).join(" · ") || "Aucune"}`,
      "",
      "Étapes exécutées",
      ...stages.map((stage, index) => `${index + 1}. ${stage.title} — ${stage.summary}`),
      "",
      "Décisions locales",
      ...localDecisions.map(([domain, item]) => `${domain}: ${item.state} (${item.severity})`),
    ].join("\n");
    downloadTextFile(`ibee-preuve-${event.source_event_id}.txt`, report);
  };

  return <>
    <PageHeader
      eyebrow="TRACE OPÉRATIONNELLE"
      title={`Événement ${event.source_event_id}`}
      subtitle={`${event.hive_name || "Ruche"} · preuve complète du parcours d’une observation fiable`}
      actions={<div className="event-header-actions">
        <Badge tone={tone(event.severity)}>{event.severity}</Badge>
        <button type="button" className="btn secondary" onClick={copyEventId}><Copy size={15}/>{copied ? "ID copié" : "Copier l’ID"}</button>
        <button type="button" className="btn secondary event-download-proof" onClick={downloadProof}><Download size={15}/> Télécharger la preuve</button>
        <button type="button" className="btn secondary" onClick={() => go("pipeline")}><ArrowLeft/> Retour au pipeline</button>
      </div>}
    />

    <section className="event-overview-strip">
      <article><small>TYPE D’ÉVÉNEMENT</small><b>{event.event_type?.replaceAll("_", " ") || "Événement opérationnel"}</b><span>{event.source_event_id}</span></article>
      <article><small>RUCHE ET SIGNAL</small><b>{event.hive_name || "Ruche non résolue"}</b><span>{SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"}</span></article>
      <article><small>TRAITEMENT</small><b>{processingDuration}</b><span>Observation → projection</span></article>
      <article><small>PREUVES DISPONIBLES</small><b>{stages.length}/{stages.length}</b><span>{localDecisions.length} décision{localDecisions.length > 1 ? "s" : ""} locale{localDecisions.length > 1 ? "s" : ""}</span></article>
    </section>

    <section className={`event-location-banner event-location-banner-refined ${hasOperationalDeviation ? tone(event.severity) : "ok"}`}>
      <span><Pulse/></span>
      <div>
        <small>LOCALISATION DU DIAGNOSTIC</small>
        <strong>{hasOperationalDeviation ? "Écart opérationnel localisé dans la décision" : "Aucune rupture détectée dans le parcours"}</strong>
        <p>{hasOperationalDeviation ? "Le transport, le contrat et les contrôles sont valides. La politique métier a produit un état nécessitant une attention." : "Toutes les étapes ont abouti et l’état fiable a été projeté dans l’Operational Twin."}</p>
      </div>
      <Badge tone={hasOperationalDeviation ? tone(event.severity) : "ok"}>{hasOperationalDeviation ? stages[problemStage].title : "PARCOURS COMPLET"}</Badge>
    </section>

    <section className="panel interactive-event-trace refined-event-trace">
      <div className="panel-head event-trace-head">
        <div><span className="section-kicker">PARCOURS INTERACTIF</span><span className="muted-count">Sélectionnez une étape pour consulter sa preuve</span></div>
        <span className="trace-completion"><i/><b>100 %</b> · {stages.length} étapes exécutées</span>
      </div>
      <div className="event-progress-line" aria-hidden="true"><i style={{ width: `${((selectedStage + 1) / stages.length) * 100}%` }}/></div>
      <div className="interactive-event-track">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const state = index === problemStage ? tone(event.severity) : "ok";
          return <div className="interactive-event-step-wrap" key={stage.title}>
            <button type="button" className={`interactive-event-step ${state} ${selectedStage === index ? "selected" : ""}`} onClick={() => goToStage(index)} aria-pressed={selectedStage === index}>
              <span className="event-step-number">{index + 1}</span>
              <span className="event-step-icon">{stage.isImage ? <img src={Icon} alt="" aria-hidden="true"/> : <Icon/>}</span>
              <b>{stage.title}</b><small>{stage.component}</small>
              <em>{index === problemStage ? "ÉCART ICI" : index <= selectedStage ? "VALIDÉE" : "PASS"}</em>
            </button>
            {index < stages.length - 1 && <span className={`event-step-link ${index + 1 === problemStage ? tone(event.severity) : "ok"}`} aria-hidden="true"><i/></span>}
          </div>;
        })}
      </div>
    </section>

    <div className="event-proof-layout refined-event-proof-layout">
      <section className={`panel selected-stage-proof refined-stage-proof ${selectedStage === problemStage ? tone(event.severity) : "ok"}`}>
        <div className="selected-stage-title">
          <span>{selectedStage + 1}</span>
          <div><small>ÉTAPE SÉLECTIONNÉE</small><h2>{activeStage.title}</h2><p>{activeStage.component}</p></div>
          <Badge tone={selectedStage === problemStage ? tone(event.severity) : "ok"}>{selectedStage === problemStage ? "ÉCART" : "VALIDÉE"}</Badge>
        </div>
        <p className="stage-proof-summary">{activeStage.summary}</p>
        <dl>{activeStage.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value ?? "—")}</dd></div>)}</dl>
        <footer className="stage-proof-navigation">
          <button type="button" className="btn secondary" disabled={selectedStage === 0} onClick={() => goToStage(selectedStage - 1)}><ChevronLeft size={16}/> Étape précédente</button>
          <span>{selectedStage + 1} / {stages.length}</span>
          <button type="button" className="btn secondary" disabled={selectedStage === stages.length - 1} onClick={() => goToStage(selectedStage + 1)}>Étape suivante <ChevronRight size={16}/></button>
        </footer>
      </section>

      <aside className="panel event-decision-proof refined-event-decision-proof">
        <div className="panel-head"><span className="section-kicker">IMPACT OPÉRATIONNEL</span><Badge tone={tone(event.severity)}>{event.severity}</Badge></div>
        <div className="event-value-transition"><span><small>Avant</small><b>{event.previous_value ?? "—"}</b></span><CaretRight/><span><small>Après</small><b>{event.new_value ?? "—"}</b></span></div>
        <div className="event-signal-proof"><small>Signal concerné</small><b>{SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"}</b><p>{event.reason_codes?.length ? event.reason_codes.join(" · ") : "Aucune raison bloquante enregistrée."}</p></div>
        <div className="event-audit-facts">
          <span><small>Observé</small><b>{date(event.observed_at)}</b></span>
          <span><small>Projeté</small><b>{date(event.projected_at)}</b></span>
          <span><small>Durée</small><b>{processingDuration}</b></span>
        </div>
        <button type="button" className="btn secondary full" onClick={() => goToStage(5)}>Revenir à la décision</button>
      </aside>
    </div>

    <section className="panel event-local-decisions refined-local-decisions">
      <div className="panel-head"><div><span className="section-kicker">DÉCISIONS LOCALES</span><span className="muted-count">Sous-décisions ayant contribué à l’état global</span></div><span className="muted-count">{localDecisions.length} domaines évalués</span></div>
      <div>{localDecisions.map(([domain, item]) => <article className={tone(item.severity)} key={domain}><span><small>{domain}</small><b>{item.state}</b><p>{item.reason || "État produit par la politique locale."}</p></span><Badge tone={tone(item.severity)}>{item.severity}</Badge></article>)}</div>
      {!localDecisions.length && <p className="event-empty-local">Aucune décision locale n’a été enregistrée pour cet événement.</p>}
    </section>
  </>;
}

export function OperationalGovernancePage({ data }) {
  const activeContracts = data.contracts.filter((contract) => String(contract.status).toUpperCase() === "ACTIVE");
  const activeProfiles = data.profiles.filter((profile) => profile.is_active);
  const canonicalContract = data.contracts[0];
  const imageForSource = (source) => String(source.id || source.name).toLowerCase().includes("ttn") ? ttnAsset : chirpStackAsset;
  return <><PageHeader eyebrow="PILIER 1 - CONFIANCE DES ENTREES" title="Contrats et sources" subtitle="Chaque producteur conserve son langage externe ; les adapters convergent vers le même contrat opérationnel de ruche." actions={<button className="btn secondary" onClick={data.refresh}><Pulse/> Actualiser</button>}/>
    <div className="metric-row operational-metrics governance-metrics"><Metric icon={Broadcast} label="Sources déclarées" value={data.sources.length} sub="ChirpStack et TTN" tone="blue"/><Metric icon={ShieldCheck} label="Contrats actifs" value={activeContracts.length} sub="Schéma canonique" tone="green"/><Metric icon={SlidersHorizontal} label="Adapters disponibles" value={data.sources.filter((source) => source.adapter).length} sub="Ports d'entrée" tone="purple"/><Metric icon={House} label="Profils actifs" value={activeProfiles.length} sub="Contexte des ruches" tone="orange"/></div>
    <section className="panel governance-topology" style={{ "--route-mask": `url("${routeLineAsset}")` }}>
      <div className="panel-head"><div><span className="section-kicker">TOPOLOGIE DES ENTREES</span><span className={`live-dot ${data.error ? "error" : data.loading ? "waiting" : ""}`}>{data.error ? "Sources indisponibles" : data.loading ? "Synchronisation…" : "Gouvernance active"}</span></div><span className="muted-count">Formats externes → langage I-BEE</span></div>
      <div className="governance-map">
        <div className="governance-source-lanes">
          {data.sources.map((source, index) => <article className={`governance-source-card ${tone(source.status)}`} key={source.id}>
            <div className={`governance-source-visual ${source.id}`}><img src={imageForSource(source)} alt={`Logo ${source.name}`}/><span>{index + 1}</span></div>
            <div><small>PRODUCTEUR IOT</small><h2>{source.name}</h2><p>{source.transport} · {source.contract}</p></div>
            <Badge tone={tone(source.status)}>{source.status}</Badge>
            <dl><div><dt>Transport</dt><dd>{source.transport}</dd></div><div><dt>Adapter</dt><dd>{source.adapter}</dd></div></dl>
          </article>)}
        </div>
        <div className="governance-convergence" aria-hidden="true">{data.sources.map((source) => <span className={tone(source.status)} key={source.id}><i/></span>)}</div>
        <article className="governance-adapter-hub"><span className="governance-hub-image"><img src={adapterAsset} alt="" aria-hidden="true"/></span><small>PORT D'ENTRÉE</small><h2>Adapter Registry</h2><p>Sélectionne l’adapter compatible et produit une observation canonique.</p><div>{data.sources.map((source) => <span key={source.id}><i/>{source.adapter}</span>)}</div></article>
        <div className="governance-canonical-link" aria-hidden="true"><span/><i/></div>
        <article className="governance-contract-hub"><header><span><img src={contractAsset} alt="" aria-hidden="true"/></span><div><small>CONTRAT CANONIQUE</small><h2>{canonicalContract?.id || "Operational Sensor Payload"}</h2><p>Version {canonicalContract?.version || "1.0.0"}</p></div><Badge tone="ok">{canonicalContract?.status || "ACTIVE"}</Badge></header><div className="contract-operational-visual"><img src={operationalSignalsAsset} alt="" aria-hidden="true"/><span><small>VOCABULAIRE OPÉRATIONNEL</small><b>5 signaux TOR normalisés</b></span></div><div className="contract-signal-grid">{(canonicalContract?.signals || Object.keys(SIGNAL_LABELS)).map((signal) => <span key={signal}><ShieldCheck/><b>{SIGNAL_LABELS[signal] || signal}</b><small>{signal}</small></span>)}</div></article>
      </div>
      {!data.sources.length && <EmptyOperationalState title="Aucune source déclarée" text="Une source apparaîtra après sa configuration dans le pipeline."/>}
    </section>
    <section className="panel governance-profiles"><div className="panel-head"><div><span className="section-kicker">PROFILS OPERATIONNELS DES RUCHES</span><span className="muted-count">{data.profiles.length} profils</span></div><Badge tone="neutral">LECTURE SEULE</Badge></div>{data.profiles.length ? <div className="governance-profile-grid">{data.profiles.map((profile) => <article key={profile.id}><span><House/><i className={profile.is_active ? "active" : ""}/></span><div><small>PROFIL DE RUCHE</small><b>{profile.name}</b><p>Politique et contrat applicables à l’équipement associé.</p></div><strong>v{profile.version}</strong><Badge tone={profile.is_active ? "ok" : "neutral"}>{profile.is_active ? "ACTIF" : "INACTIF"}</Badge></article>)}</div> : <p className="empty-copy">Aucun profil n'est encore rattaché à une ruche.</p>}</section>
  </>;
}

export function OperationalBeekeepersPage({ data, openTwin }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortMode, setSortMode] = useState("attention");
  const [viewMode, setViewMode] = useState("cards");
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());

  const allGroups = Object.values((data.twins || []).reduce((result, twin) => {
    const name = twin.beekeeper_name || twin.apiculteur_name || twin.owner_name || "Apiculteur non renseigné";
    if (!result[name]) {
      result[name] = {
        name,
        twins: [],
        critical: 0,
        warning: 0,
        degraded: 0,
        normal: 0,
        latestProjection: null,
      };
    }
    const group = result[name];
    const severity = String(twin.global_severity || "NORMAL").toUpperCase();
    group.twins.push(twin);
    if (severity === "CRITICAL") group.critical += 1;
    else if (severity === "WARNING") group.warning += 1;
    else if (severity === "DEGRADED") group.degraded += 1;
    else group.normal += 1;
    if (timestamp(twin.last_projected_at) > timestamp(group.latestProjection)) {
      group.latestProjection = twin.last_projected_at;
    }
    return result;
  }, {}));

  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const groups = allGroups
    .filter((group) => {
      const attention = group.critical + group.warning + group.degraded;
      const matchesStatus = statusFilter === "ALL"
        || (statusFilter === "ATTENTION" && attention > 0)
        || (statusFilter === "CRITICAL" && group.critical > 0)
        || (statusFilter === "NORMAL" && attention === 0);
      const matchesQuery = !normalizedQuery || searchable(
        group.name,
        group.twins.map((twin) => [twin.hive_name, twin.global_severity]),
      ).includes(normalizedQuery);
      return matchesStatus && matchesQuery;
    })
    .sort((first, second) => {
      if (sortMode === "name") return first.name.localeCompare(second.name, "fr");
      if (sortMode === "hives") return second.twins.length - first.twins.length;
      const firstAttention = (first.critical * 3) + (first.warning * 2) + first.degraded;
      const secondAttention = (second.critical * 3) + (second.warning * 2) + second.degraded;
      return secondAttention - firstAttention || first.name.localeCompare(second.name, "fr");
    });

  const totalTwins = allGroups.reduce((sum, group) => sum + group.twins.length, 0);
  const totalCritical = allGroups.reduce((sum, group) => sum + group.critical, 0);
  const totalWarning = allGroups.reduce((sum, group) => sum + group.warning + group.degraded, 0);
  const totalNormal = allGroups.reduce((sum, group) => sum + group.normal, 0);
  const healthRate = totalTwins ? Math.round((totalNormal / totalTwins) * 100) : 0;

  const toggleExpanded = (name) => {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return <>
    <PageHeader
      eyebrow="SUPERVISION MÉTIER"
      title="Apiculteurs suivis"
      subtitle="Vue consolidée des apiculteurs, de leurs ruches projetées et des états qui nécessitent une attention opérationnelle."
    />

    <section className="beekeeper-summary-grid" aria-label="Synthèse de la supervision des apiculteurs">
      <article className="beekeeper-summary-card primary">
        <span><Users size={20} /></span>
        <div><small>Apiculteurs suivis</small><b>{allGroups.length}</b><p>Périmètre métier actuellement visible.</p></div>
      </article>
      <article className="beekeeper-summary-card blue">
        <span><House size={20} /></span>
        <div><small>Ruches projetées</small><b>{totalTwins}</b><p>Twins rattachés aux apiculteurs suivis.</p></div>
      </article>
      <article className="beekeeper-summary-card warning">
        <span><WarningCircle size={20} /></span>
        <div><small>Attention requise</small><b>{totalCritical + totalWarning}</b><p>{totalCritical} critiques · {totalWarning} à surveiller.</p></div>
      </article>
      <article className="beekeeper-summary-card healthy">
        <span><ShieldCheck size={20} /></span>
        <div><small>Flotte normale</small><b>{healthRate}%</b><p>{totalNormal} ruche{totalNormal > 1 ? "s" : ""} sans alerte active.</p></div>
      </article>
    </section>

    <section className="panel operational-beekeeper-toolbar beekeeper-toolbar-refined">
      <div className="beekeeper-toolbar-copy">
        <span className="section-kicker">RÉPERTOIRE OPÉRATIONNEL</span>
        <strong>{groups.length}</strong>
        <span>apiculteur{groups.length > 1 ? "s" : ""} correspondant aux filtres</span>
      </div>

      <div className="beekeeper-toolbar-controls">
        <label className="beekeeper-search">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un apiculteur ou une ruche" />
        </label>

        <div className="beekeeper-status-filter" aria-label="Filtrer les apiculteurs">
          {["ALL", "ATTENTION", "CRITICAL", "NORMAL"].map((value) => (
            <button type="button" key={value} className={statusFilter === value ? "active" : ""} onClick={() => setStatusFilter(value)}>
              {value === "ALL" ? "Tous" : value === "ATTENTION" ? "À suivre" : value === "CRITICAL" ? "Critiques" : "Normaux"}
            </button>
          ))}
        </div>

        <label className="beekeeper-sort">
          <ArrowUpDown size={15} />
          <select value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label="Trier les apiculteurs">
            <option value="attention">Priorité opérationnelle</option>
            <option value="name">Nom de l’apiculteur</option>
            <option value="hives">Nombre de ruches</option>
          </select>
        </label>

        <div className="beekeeper-view-toggle" aria-label="Mode d’affichage">
          <button type="button" className={viewMode === "cards" ? "active" : ""} onClick={() => setViewMode("cards")} title="Vue cartes"><LayoutGrid size={16} /></button>
          <button type="button" className={viewMode === "list" ? "active" : ""} onClick={() => setViewMode("list")} title="Vue liste"><ListIcon size={16} /></button>
        </div>
      </div>
    </section>

    <section className={`operational-beekeeper-grid refined ${viewMode === "list" ? "is-list" : "is-cards"}`}>
      {groups.map((group) => {
        const attentionCount = group.critical + group.warning + group.degraded;
        const groupHealth = group.twins.length ? Math.round((group.normal / group.twins.length) * 100) : 0;
        const expanded = expandedGroups.has(group.name);
        const sortedTwins = [...group.twins].sort((first, second) => {
          const priority = { CRITICAL: 3, WARNING: 2, DEGRADED: 1, NORMAL: 0 };
          return (priority[String(second.global_severity || "NORMAL").toUpperCase()] || 0)
            - (priority[String(first.global_severity || "NORMAL").toUpperCase()] || 0);
        });
        const visibleTwins = expanded || viewMode === "list" ? sortedTwins : sortedTwins.slice(0, 5);
        const groupTone = group.critical ? "bad" : attentionCount ? "warn" : "ok";
        const statusLabel = group.critical ? "Attention immédiate" : attentionCount ? "À surveiller" : "Opérationnel";

        return <article className={`panel operational-beekeeper-card refined ${groupTone}`} key={group.name}>
          <header className="beekeeper-card-header">
            <span className="beekeeper-avatar"><House size={21} /></span>
            <div className="beekeeper-identity">
              <small>APICULTEUR</small>
              <h2>{group.name}</h2>
              <p>{group.twins.length} ruche{group.twins.length > 1 ? "s" : ""} suivie{group.twins.length > 1 ? "s" : ""} · dernière projection {date(group.latestProjection)}</p>
            </div>
            <Badge tone={groupTone}>{statusLabel}</Badge>
          </header>

          <div className="beekeeper-health-block">
            <div>
              <span>État global du portefeuille</span>
              <b>{groupHealth}% normal</b>
            </div>
            <div className="beekeeper-health-track"><i style={{ width: `${groupHealth}%` }} /></div>
          </div>

          <dl className="beekeeper-kpi-grid">
            <div><dt>Ruches projetées</dt><dd>{group.twins.length}</dd></div>
            <div><dt>Normales</dt><dd>{group.normal}</dd></div>
            <div><dt>À surveiller</dt><dd>{group.warning + group.degraded}</dd></div>
            <div><dt>Critiques</dt><dd>{group.critical}</dd></div>
          </dl>

          <div className="beekeeper-hive-section-head">
            <div><span className="section-kicker">RUCHES RATTACHÉES</span><small>Sélectionnez une ruche pour ouvrir son Twin</small></div>
            <span>{group.twins.length}</span>
          </div>

          <div className="operational-beekeeper-hives refined">
            {visibleTwins.map((twin) => (
              <button type="button" key={twin.id || twin.hive_id} onClick={() => openTwin(twin.hive_id)}>
                <span className={`status-dot ${tone(twin.global_severity)}`} />
                <span className="beekeeper-hive-name">
                  <b>{twin.hive_name}</b>
                  <small>Projetée à {date(twin.last_projected_at || twin.last_observed_at)}</small>
                </span>
                <Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge>
                <span className="beekeeper-open-twin">Ouvrir <CaretRight /></span>
              </button>
            ))}
          </div>

          {viewMode === "cards" && group.twins.length > 5 && (
            <button type="button" className="beekeeper-expand-button" onClick={() => toggleExpanded(group.name)}>
              <span>{expanded ? "Réduire la liste" : `Afficher les ${group.twins.length} ruches`}</span>
              <ChevronDown className={expanded ? "rotated" : ""} size={16} />
            </button>
          )}
        </article>;
      })}
    </section>

    {!groups.length && <EmptyOperationalState title="Aucun apiculteur trouvé" text="Modifiez la recherche ou les filtres pour afficher les Operational Twins associés." />}
  </>;
}

export function OperationalAccountPage({ user, onLogout, go, open3DSupervision }) {
  const displayName = user?.full_name || user?.name || user?.email?.split("@")[0] || "Superviseur";
  const email = user?.email || "superviseur@ibee.local";
  const [copied, setCopied] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [compactMode, setCompactMode] = useState(() => localStorage.getItem("ibee.preference.compact") === "true");
  const [reducedMotion, setReducedMotion] = useState(() => localStorage.getItem("ibee.preference.reduced-motion") === "true");
  const [threeDEnabled, setThreeDEnabled] = useState(() => localStorage.getItem(THREE_D_PREFERENCE_KEY) !== "false");

  useEffect(() => {
    localStorage.setItem("ibee.preference.compact", String(compactMode));
    document.documentElement.dataset.ibeeCompact = compactMode ? "true" : "false";
  }, [compactMode]);

  useEffect(() => {
    localStorage.setItem("ibee.preference.reduced-motion", String(reducedMotion));
    document.documentElement.dataset.ibeeReducedMotion = reducedMotion ? "true" : "false";
  }, [reducedMotion]);

  useEffect(() => {
    localStorage.setItem(THREE_D_PREFERENCE_KEY, String(threeDEnabled));
    document.documentElement.dataset.ibeeThreeDEnabled = threeDEnabled ? "true" : "false";
  }, [threeDEnabled]);

  const copyEmail = async () => {
    const ok = await copyText(email);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1400);
  };

  const sessionDevice = globalThis.navigator?.platform || "Navigateur actif";
  const sessionBrowser = globalThis.navigator?.userAgentData?.brands?.[0]?.brand || "Session web sécurisée";

  return <>
    <PageHeader
      eyebrow="ESPACE SUPERVISEUR"
      title="Compte et paramètres"
      subtitle="Gérez votre session, vos préférences d’affichage et vos accès aux outils de supervision."
      actions={<button type="button" className="btn secondary account-header-action" onClick={() => open3DSupervision?.()}><Cube/> Ouvrir la supervision</button>}
    />

    <section className="account-overview-grid">
      <article className="panel account-profile-card">
        <div className="account-profile-cover" />
        <div className="account-profile-main">
          <span className="avatar account-avatar">{displayName[0]?.toUpperCase() || "S"}</span>
          <div>
            <span className="section-kicker">COMPTE CONNECTÉ</span>
            <h2>{displayName}</h2>
            <button type="button" className="account-email-copy" onClick={copyEmail}>
              <span>{email}</span>
              <Copy size={14} />
              <small>{copied ? "Copié" : "Copier"}</small>
            </button>
          </div>
          <Badge tone="ok">SESSION ACTIVE</Badge>
        </div>
        <div className="account-profile-facts">
          <span><small>Rôle</small><b>Superviseur</b></span>
          <span><small>Espace</small><b>Supervision opérationnelle</b></span>
          <span><small>Coopérative</small><b>Mohamed Moutaoikil</b></span>
        </div>
      </article>

      <article className="panel account-access-card">
        <header>
          <div><span className="section-kicker">PÉRIMÈTRE D’ACCÈS</span><h2>Capacités disponibles</h2></div>
          <span className="account-access-count">4 modules</span>
        </header>
        <div className="account-access-grid">
          <button type="button" onClick={() => go?.("pipeline")}><Broadcast/><span><b>Sources et pipeline</b><small>Contrats, événements et santé du flux</small></span><CaretRight/></button>
          <button type="button" onClick={() => go?.("decisions")}><ListChecks/><span><b>Décisions opérationnelles</b><small>Lecture des décisions et preuves persistantes</small></span><CaretRight/></button>
          <button type="button" onClick={() => go?.("twins")}><Cube/><span><b>Operational Twins</b><small>Supervision 3D et état courant des ruches</small></span><CaretRight/></button>
          <button type="button" onClick={() => go?.("simulation")}><Flask/><span><b>Laboratoire isolé</b><small>Rejouer une panne sans toucher à la production</small></span><CaretRight/></button>
        </div>
      </article>
    </section>

    <section className="account-settings-grid">
      <article className="panel account-session-card">
        <header>
          <span className="account-section-icon"><MonitorCog size={20}/></span>
          <div><span className="section-kicker">SESSION COURANTE</span><h2>Connexion active</h2></div>
          <Badge tone="ok">SÉCURISÉE</Badge>
        </header>
        <dl>
          <div><dt>Appareil</dt><dd>{sessionDevice}</dd></div>
          <div><dt>Environnement</dt><dd>{sessionBrowser}</dd></div>
          <div><dt>Canal</dt><dd>Interface Web I-BEE</dd></div>
          <div><dt>État</dt><dd>Authentifié</dd></div>
        </dl>
        <div className="account-security-note"><KeyRound size={16}/><span>La déconnexion ferme uniquement la session active sur cet appareil.</span></div>
      </article>

      <article className="panel account-preferences-card">
        <header>
          <span className="account-section-icon green"><Gear size={20}/></span>
          <div><span className="section-kicker">PRÉFÉRENCES LOCALES</span><h2>Affichage de l’interface</h2></div>
        </header>
        <label className="account-preference-row">
          <span><b>Mode compact</b><small>Réduit légèrement les espacements des tableaux et panneaux.</small></span>
          <input type="checkbox" checked={compactMode} onChange={(event) => setCompactMode(event.target.checked)} />
          <i />
        </label>
        <label className="account-preference-row account-preference-row-3d">
          <span><b>Vue 3D interactive</b><small>Autorise la supervision 3D sur ce poste. Désactivez-la si le rendu ralentit l’interface ; la vue Liste restera disponible.</small></span>
          <input type="checkbox" checked={threeDEnabled} onChange={(event) => setThreeDEnabled(event.target.checked)} />
          <i />
        </label>
        <label className="account-preference-row">
          <span><b>Réduire les animations</b><small>Limite les transitions visuelles sur cet appareil.</small></span>
          <input type="checkbox" checked={reducedMotion} onChange={(event) => setReducedMotion(event.target.checked)} />
          <i />
        </label>
        <div className="account-preference-status"><CheckCircle2 size={16}/><span>Les préférences sont enregistrées localement dans ce navigateur.</span></div>
      </article>
    </section>

    <section className="panel account-actions-card">
      <div className="account-actions-copy">
        <span className="account-section-icon warning"><UserRoundCheck size={20}/></span>
        <div><span className="section-kicker">GESTION DE SESSION</span><h2>Déconnexion du superviseur</h2><p>Terminez la session lorsque vous quittez ce poste de supervision.</p></div>
      </div>
      <button type="button" className="btn account-logout-button" onClick={() => setLogoutOpen(true)}><LogOut size={17}/> Se déconnecter</button>
    </section>

    <section className="account-admin-note">
      <Gear size={18}/>
      <div><strong>Administration centralisée</strong><p>La création des comptes, les rôles et les associations de coopérative restent réservés au super administrateur.</p></div>
      <span>Lecture seule</span>
    </section>

    {logoutOpen && <div className="account-logout-backdrop" role="presentation">
      <section className="account-logout-dialog" role="dialog" aria-modal="true" aria-label="Confirmer la déconnexion">
        <span className="account-logout-dialog-icon"><LogOut size={25}/></span>
        <h2>Fermer la session ?</h2>
        <p>Vous devrez vous authentifier de nouveau pour accéder à la supervision I-BEE.</p>
        <footer>
          <button type="button" className="btn secondary" onClick={() => setLogoutOpen(false)}>Annuler</button>
          <button type="button" className="btn account-logout-confirm" onClick={onLogout}>Confirmer la déconnexion</button>
        </footer>
      </section>
    </div>}
  </>;
}

export function OperationalNotificationsPage({ data, go, openEvent }) {
  const [filter, setFilter] = useState("ALL");
  const [readIds, setReadIds] = useState(() => new Set());
  const notifications = [
    ...(data.incidents || []).map((incident) => ({
      id: `incident-${incident.id}`,
      kind: "INCIDENT",
      severity: incident.severity || "WARNING",
      title: `Incident sur ${incident.hive_name || "une ruche"}`,
      description: `${SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État opérationnel"} · ${(incident.reason_codes || ["Diagnostic à qualifier"])[0]}`,
      timestamp: incident.observed_at || incident.projected_at,
      eventId: incident.source_event_id,
      target: "incidents",
    })),
    ...(data.events || []).filter((event) => ["WARNING", "DEGRADED", "CRITICAL"].includes(String(event.severity).toUpperCase())).map((event) => ({
      id: `event-${event.id}`,
      kind: "EVENEMENT",
      severity: event.severity || "WARNING",
      title: `${event.hive_name || "Ruche non résolue"} nécessite une attention`,
      description: `${SIGNAL_LABELS[event.signal_type] || event.signal_type || event.event_type || "Signal opérationnel"} · ${(event.reason_codes || ["Décision opérationnelle"])[0]}`,
      timestamp: event.projected_at || event.observed_at,
      eventId: event.source_event_id,
      target: "event",
    })),
    ...(data.decisions || []).filter((decision) => String(decision.global_severity).toUpperCase() === "CRITICAL").map((decision) => ({
      id: `decision-${decision.id}`,
      kind: "DECISION",
      severity: decision.global_severity,
      title: `Décision CRITICAL pour ${decision.hive_name || "une ruche"}`,
      description: (decision.primary_reasons || ["Politique opérationnelle prioritaire"])[0],
      timestamp: decision.evaluated_at,
      eventId: decision.source_event_id,
      target: "decisions",
    })),
  ].sort((left, right) => timestamp(right.timestamp) - timestamp(left.timestamp));
  const visible = notifications.filter((item) => filter === "ALL" || item.kind === filter);
  const unreadCount = notifications.filter((item) => !readIds.has(item.id)).length;
  const criticalCount = notifications.filter((item) => item.severity === "CRITICAL").length;
  const openNotification = (item) => {
    setReadIds((current) => new Set([...current, item.id]));
    if (item.eventId && item.target === "event") {
      openEvent?.(item.eventId);
      return;
    }
    go?.(item.target);
  };

  return <><PageHeader eyebrow="SUPERVISION OPERATIONNELLE" title="Notifications" subtitle="Alertes et décisions récentes nécessitant une lecture ou une action du superviseur." actions={<button type="button" className="btn secondary" onClick={() => setReadIds(new Set(notifications.map((item) => item.id)))} disabled={!unreadCount}><ShieldCheck/> Tout marquer lu</button>}/>
    <div className="operational-notifications">
      <section className="panel operational-notification-list">
        <div className="notification-toolbar">
          <div className="notification-filters">{[["ALL", "Toutes"], ["INCIDENT", "Incidents"], ["EVENEMENT", "Événements"], ["DECISION", "Décisions"]].map(([value, label]) => <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div>
          <div className="notification-toolbar-actions">
            <span className="notification-count"><b>{unreadCount}</b> à lire</span>
            <span className="notification-count critical"><b>{criticalCount}</b> critiques</span>
            <button type="button" className="mark-read" onClick={() => setReadIds(new Set(notifications.map((item) => item.id)))} disabled={!unreadCount}>Marquer comme lues</button>
          </div>
        </div>
        <div className="notification-feed">{visible.map((item) => <button type="button" key={item.id} className={`operational-notification ${readIds.has(item.id) ? "" : "unread"} ${tone(item.severity)}`} onClick={() => openNotification(item)}><span className={`operational-notification-icon ${tone(item.severity)}`}><Bell size={16}/></span><span className="operational-notification-copy"><span className="operational-notification-kind">{item.kind}</span><strong>{item.title}</strong><span>{item.description}</span></span><time>{date(item.timestamp)}</time><CaretRight/></button>)}{!visible.length && <EmptyOperationalState title="Aucune notification" text="Aucune alerte ne correspond au filtre sélectionné."/>}</div>
      </section>
    </div>
  </>;
}

function buildOperationalReplayFrames(twin) {
  const now = timestamp(twin.last_projected_at) || Date.now();
  const currentSignals = (twin.signals || []).map((signal) => ({
    ...signal,
    label: SIGNAL_LABELS[signal.signal_type] || signal.signal_type,
    renderedValue: signal.current_state || "Indisponible",
  }));
  const normalSignals = currentSignals.map((signal) => ({ ...signal, local_severity: "NORMAL" }));
  const warningSignals = currentSignals.map((signal) => {
    if (signal.signal_type === "BACKUP_POWER_AVAILABLE") return { ...signal, current_state: "Indisponible", renderedValue: "Indisponible", local_severity: "WARNING" };
    if (signal.signal_type === "POWER_VOLTAGE") return { ...signal, current_state: "11,8 V", renderedValue: "11,8 V", local_severity: "WARNING" };
    return { ...signal, local_severity: "NORMAL" };
  });
  const criticalSignals = warningSignals.map((signal) => signal.signal_type === "POWER_VOLTAGE"
    ? { ...signal, current_state: "9,6 V", renderedValue: "9,6 V", local_severity: "CRITICAL" }
    : signal);
  const restoredSignals = currentSignals.map((signal) => signal.signal_type === "POWER_VOLTAGE"
    ? { ...signal, current_state: "12,2 V", renderedValue: "12,2 V", local_severity: "WARNING" }
    : signal.signal_type === "BACKUP_POWER_AVAILABLE"
      ? { ...signal, current_state: "Indisponible", renderedValue: "Indisponible", local_severity: "WARNING" }
      : { ...signal, local_severity: "NORMAL" });
  const makeFrame = (signals, severity, index) => {
    const primarySignal = playbackPrimarySignal(signals);
    return {
      id: `operational-${twin.hive_id}-${index}`,
      timestamp: new Date(now - [32, 25, 17, 8, 0][index] * 60 * 1000).toISOString(),
      title: playbackStateLabel(severity),
      detail: primarySignal ? `${primarySignal.label} : ${primarySignal.renderedValue}` : "Aucune raison",
      severity,
      primaryCause: primarySignal ? `${primarySignal.label} · ${primarySignal.renderedValue}` : "Aucune raison",
      primarySignalType: primarySignal?.signal_type || null,
      signals,
      kind: "operational",
    };
  };
  return [
    makeFrame(normalSignals, "NORMAL", 0),
    makeFrame(warningSignals, "WARNING", 1),
    makeFrame(criticalSignals, "CRITICAL", 2),
    makeFrame(restoredSignals, "WARNING", 3),
    makeFrame(normalSignals, "NORMAL", 4),
  ];
}

export function OperationalIncidentsPage({ data, openEvent, go }) {
  const incidents = data.incidents || [];
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [sort, setSort] = useState("recent");
  const [selectedId, setSelectedId] = useState(null);
  const [focusMode, setFocusMode] = useState(false);
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const typeMatches = (incident) => {
    const type = String(incident.event_type || "").toUpperCase();
    if (typeFilter === "TWIN") return type.includes("TWIN");
    if (typeFilter === "GLOBAL") return type.includes("GLOBAL") || type.includes("SEVERITY");
    if (typeFilter === "SIGNAL") return type.includes("SIGNAL");
    return true;
  };
  const visible = incidents
    .filter((incident) => severity === "ALL" || incident.severity === severity)
    .filter(typeMatches)
    .filter((incident) => !normalizedQuery || searchable(
      incident.event_type, incident.hive_name, incident.signal_type,
      SIGNAL_LABELS[incident.signal_type], incident.reason_codes, incident.source_event_id,
    ).includes(normalizedQuery))
    .sort((left, right) => sort === "severity"
      ? (SEVERITY_PRIORITY[right.severity] || 0) - (SEVERITY_PRIORITY[left.severity] || 0)
      : sort === "oldest"
        ? timestamp(left.observed_at || left.projected_at) - timestamp(right.observed_at || right.projected_at)
        : timestamp(right.observed_at || right.projected_at) - timestamp(left.observed_at || left.projected_at));
  const selected = visible.find((incident) => incident.id === selectedId) || visible[0] || null;
  const affectedHives = new Set(incidents.map((incident) => incident.hive_name).filter(Boolean)).size;
  const criticalCount = incidents.filter((incident) => incident.severity === "CRITICAL").length;
  const warningCount = incidents.filter((incident) => incident.severity === "WARNING").length;
  const criticalHives = new Set(incidents.filter((incident) => incident.severity === "CRITICAL").map((incident) => incident.hive_name).filter(Boolean)).size;
  const latestIncident = incidents.reduce((latest, item) => timestamp(item.observed_at || item.projected_at) > timestamp(latest?.observed_at || latest?.projected_at) ? item : latest, null);
  const reasonCounts = incidents.flatMap((incident) => incident.reason_codes || []).reduce((result, reason) => {
    result[reason] = (result[reason] || 0) + 1;
    return result;
  }, {});
  const dominantReason = Object.entries(reasonCounts).sort((left, right) => right[1] - left[1])[0];
  const activeFilters = Number(Boolean(query)) + Number(severity !== "ALL") + Number(typeFilter !== "ALL");

  return <>
    <PageHeader
      eyebrow="SUPERVISION TECHNIQUE"
      title="Incidents techniques"
      subtitle="Analyse technique des changements opérationnels nécessitant une attention du superviseur."
    />

    <div className="metric-row operational-metrics attention-metrics refined-incident-metrics">
      <Metric icon={WarningCircle} label="Incidents détectés" value={data.summary?.incidents_open ?? incidents.length} sub="Événements à examiner" tone="orange"/>
      <Metric icon={ShieldCheck} label="Critiques" value={criticalCount} sub="Priorité immédiate" tone="orange"/>
      <Metric icon={Clock} label="Avertissements" value={warningCount} sub="Surveillance requise" tone="blue"/>
      <Metric icon={House} label="Ruches affectées" value={affectedHives} sub="Périmètre courant" tone="purple"/>
    </div>

    <section className="incident-insights-strip">
      <article><small>DERNIÈRE DÉTECTION</small><strong>{latestIncident ? date(latestIncident.observed_at || latestIncident.projected_at) : "—"}</strong><p>{latestIncident?.hive_name ? `${latestIncident.hive_name} · ${latestIncident.event_type?.replaceAll("_", " ")}` : "Aucun incident disponible."}</p></article>
      <article><small>RUCHES CRITIQUES</small><strong>{criticalHives}</strong><p>Ruches possédant au moins un événement classé CRITICAL.</p></article>
      <article><small>DIAGNOSTIC DOMINANT</small><strong>{dominantReason?.[0] || "Aucun"}</strong><p>{dominantReason ? `${dominantReason[1]} occurrence${dominantReason[1] > 1 ? "s" : ""} dans le périmètre.` : "Aucun motif technique enregistré."}</p></article>
    </section>

    <section className={`attention-workspace refined-incident-workspace ${focusMode ? "is-focus-mode" : ""}`}>
      <div className="panel attention-list-panel refined-incident-list-panel">
        <header className="incident-list-intro">
          <div><span className="section-kicker">EXPLORATEUR TECHNIQUE</span><h2>Flux des changements détectés</h2><p>Recherchez un événement, filtrez sa gravité et ouvrez sa preuve complète pour comprendre son origine.</p></div>
          <div className="incident-list-stats"><span>{visible.length} visibles</span><span>{activeFilters} filtre{activeFilters > 1 ? "s" : ""} actif{activeFilters > 1 ? "s" : ""}</span></div>
        </header>
        <div className="attention-toolbar refined-incident-toolbar">
          <label className="attention-search"><span>Rechercher</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, signal, motif ou événement…"/></label>
          <div className="attention-segments" aria-label="Filtrer par gravité">
            {["ALL", "CRITICAL", "WARNING"].map((item) => <button type="button" className={severity === item ? "active" : ""} key={item} onClick={() => setSeverity(item)}>{item === "ALL" ? "Tous" : item}</button>)}
          </div>
          <label className="attention-sort incident-type-select"><Layers3/><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filtrer par type d’événement"><option value="ALL">Tous les types</option><option value="TWIN">Twin</option><option value="GLOBAL">Sévérité globale</option><option value="SIGNAL">Signaux</option></select></label>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les incidents"><option value="recent">Plus récents</option><option value="oldest">Plus anciens</option><option value="severity">Gravité</option></select></label>
          <button type="button" className={`attention-focus-toggle ${focusMode ? "active" : ""}`} onClick={() => setFocusMode((current) => !current)} title="Agrandir le panneau sélectionné"><Focus size={14}/>{focusMode ? "Quitter le focus" : "Mode focus"}</button>
          {(query || severity !== "ALL" || typeFilter !== "ALL") && <button type="button" className="attention-reset" onClick={() => { setQuery(""); setSeverity("ALL"); setTypeFilter("ALL"); }}><X/> Réinitialiser</button>}
        </div>
        <div className="attention-table-head"><span>Gravité</span><span>Incident</span><span>Ruche et signal</span><span>Diagnostic</span><span>Heure</span><span/></div>
        <div className="attention-rows refined-incident-rows">
          {visible.map((incident) => <button type="button" className={`attention-row ${selected?.id === incident.id ? "selected" : ""}`} key={incident.id} onClick={() => setSelectedId(incident.id)}>
            <Badge tone={tone(incident.severity)}>{incident.severity}</Badge>
            <span><b>{incident.event_type?.replaceAll("_", " ") || "INCIDENT OPÉRATIONNEL"}</b><small>{incident.source_event_id || `Incident #${incident.id}`}</small></span>
            <span><b>{incident.hive_name || "Ruche non résolue"}</b><small>{SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État global"}</small></span>
            <span className="attention-reasons">{incident.reason_codes?.join(" · ") || "Diagnostic disponible"}<small>{durationLabel(incident.observed_at, incident.projected_at)} jusqu’à la projection</small></span>
            <time>{date(incident.observed_at || incident.projected_at)}</time>
            <CaretRight/>
          </button>)}
          {!visible.length && <EmptyOperationalState title="Aucun incident correspondant" text="Modifiez la recherche, le type ou les filtres de gravité."/>}
        </div>
        <footer className="attention-list-footer"><b>{visible.length}</b> incident{visible.length > 1 ? "s" : ""} affiché{visible.length > 1 ? "s" : ""}<span>{incidents.length} au total</span></footer>
      </div>
      <IncidentInspector incident={selected} openEvent={openEvent} go={go}/>
    </section>
  </>;
}

export function OperationalDecisionsPage({ data, openEvent }) {
  const decisions = data.decisions || [];
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [policy, setPolicy] = useState("ALL");
  const [sort, setSort] = useState("recent");
  const [selectedId, setSelectedId] = useState(null);
  const policies = [...new Set(decisions.map((decision) => decision.policy_version).filter(Boolean))];
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const visible = decisions
    .filter((decision) => severity === "ALL" || decision.global_severity === severity)
    .filter((decision) => policy === "ALL" || decision.policy_version === policy)
    .filter((decision) => !normalizedQuery || searchable(
      decision.hive_name, decision.source_event_id, decision.primary_reasons,
      decision.policy_version, Object.values(decision.local_decisions || {}).map((item) => [item.state, item.severity]),
    ).includes(normalizedQuery))
    .sort((left, right) => sort === "severity"
      ? (SEVERITY_PRIORITY[right.global_severity] || 0) - (SEVERITY_PRIORITY[left.global_severity] || 0)
      : sort === "oldest"
        ? timestamp(left.evaluated_at) - timestamp(right.evaluated_at)
        : timestamp(right.evaluated_at) - timestamp(left.evaluated_at));
  const selected = visible.find((decision) => decision.id === selectedId) || visible[0] || null;
  const count = (level) => decisions.filter((decision) => decision.global_severity === level).length;
  const attentionCount = count("WARNING") + count("DEGRADED") + count("CRITICAL");
  const latestDecision = decisions.reduce((latest, item) => timestamp(item.evaluated_at) > timestamp(latest?.evaluated_at) ? item : latest, null);
  const recentCount = decisions.filter((decision) => timestamp(decision.evaluated_at) >= Date.now() - (24 * 60 * 60 * 1000)).length;

  return <><PageHeader eyebrow="PILIER 2 - DÉCISION OPÉRATIONNELLE" title="Centre de décisions" subtitle="Lecture consolidée des états opérationnels calculés, de leurs raisons et des preuves persistantes associées."/>
    <div className="metric-row operational-metrics decision-metrics">
      <Metric icon={ListChecks} label="Décisions évaluées" value={data.summary?.decisions_total ?? decisions.length} sub="Preuves persistantes" tone="blue"/>
      <Metric icon={ShieldCheck} label="Normales" value={data.summary?.normal ?? count("NORMAL")} sub="Aucune anomalie" tone="green"/>
      <Metric icon={Clock} label="À surveiller" value={count("DEGRADED") + count("WARNING")} sub="Dégradées et warning" tone="orange"/>
      <Metric icon={WarningCircle} label="Critiques" value={data.summary?.critical ?? count("CRITICAL")} sub="Décisions prioritaires" tone="orange"/>
    </div>
    <section className="decision-insights-strip">
      <article>
        <small>Focus opérationnel</small>
        <strong>{attentionCount} signaux à suivre</strong>
        <p>Décisions warning, dégradées ou critiques à surveiller activement.</p>
      </article>
      <article>
        <small>Dernière évaluation</small>
        <strong>{latestDecision ? date(latestDecision.evaluated_at) : "—"}</strong>
        <p>{latestDecision?.hive_name ? `Dernière ruche évaluée : ${latestDecision.hive_name}` : "Aucune décision encore évaluée."}</p>
      </article>
      <article>
        <small>Fenêtre récente</small>
        <strong>{recentCount} décision{recentCount > 1 ? "s" : ""}</strong>
        <p>Évaluations produites sur les dernières 24 heures.</p>
      </article>
    </section>
    <section className="attention-workspace decision-workspace refined-decision-workspace">
      <div className="panel attention-list-panel decision-list-panel-refined">
        <div className="decision-panel-intro">
          <div>
            <span className="section-kicker">EXPLORATEUR DES DÉCISIONS</span>
            <h2>Table de lecture des états produits</h2>
            <p>Filtrez, triez et inspectez les preuves de décision par ruche, gravité et politique.</p>
          </div>
          <div className="decision-quick-stats">
            <span>{visible.length} visibles</span>
            <span>{policies.length} politique{policies.length > 1 ? "s" : ""}</span>
            <span>{count("CRITICAL")} critiques</span>
          </div>
        </div>
        <div className="attention-toolbar decision-toolbar">
          <label className="attention-search"><span>Rechercher</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, raison, politique ou état…"/></label>
          <div className="attention-segments" aria-label="Filtrer par décision">
            {["ALL", "NORMAL", "DEGRADED", "WARNING", "CRITICAL"].map((item) => <button type="button" className={severity === item ? "active" : ""} key={item} onClick={() => setSeverity(item)}>{item === "ALL" ? "Toutes" : item}</button>)}
          </div>
          <label className="attention-sort policy-select"><Cube/><select value={policy} onChange={(event) => setPolicy(event.target.value)} aria-label="Filtrer par politique"><option value="ALL">Toutes les politiques</option>{policies.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les décisions"><option value="recent">Plus récentes</option><option value="oldest">Plus anciennes</option><option value="severity">Gravité</option></select></label>
        </div>
        <div className="attention-table-head decision-table-head"><span>Décision</span><span>Ruche</span><span>Raison principale</span><span>Politique</span><span>Évaluation</span><span/></div>
        <div className="attention-rows decision-rows-refined">
          {visible.map((decision) => {
            const locals = Object.keys(decision.local_decisions || {}).length;
            return <button type="button" className={`attention-row decision-row ${selected?.id === decision.id ? "selected" : ""}`} key={decision.id} onClick={() => setSelectedId(decision.id)}>
              <Badge tone={tone(decision.global_severity)}>{decision.global_severity}</Badge>
              <span><b>{decision.hive_name || "Ruche non résolue"}</b><small>{decision.source_event_id || `Décision #${decision.id}`}</small></span>
              <span className="attention-reasons">{decision.primary_reasons?.join(" · ") || "Aucune anomalie détectée"}<small>{locals} domaine{locals > 1 ? "s" : ""} évalué{locals > 1 ? "s" : ""}</small></span>
              <code>{decision.policy_version || "—"}</code>
              <time>{date(decision.evaluated_at)}</time>
              <CaretRight/>
            </button>;
          })}
          {!visible.length && <EmptyOperationalState title="Aucune décision correspondante" text="Modifiez la recherche, la gravité ou la version de politique."/>}
        </div>
        <footer className="attention-list-footer"><b>{visible.length}</b> décision{visible.length > 1 ? "s" : ""} affichée{visible.length > 1 ? "s" : ""}<span>{decisions.length} au total</span></footer>
      </div>
      <DecisionInspector decision={selected} openEvent={openEvent}/>
    </section>
  </>;
}

function IncidentInspector({ incident, openEvent, go }) {
  const [creating, setCreating] = useState(false);
  const [qualificationError, setQualificationError] = useState("");
  const [copied, setCopied] = useState(false);

  if (!incident) {
    return <aside className="panel attention-inspector empty refined-incident-inspector"><WarningCircle/><b>Aucun incident sélectionné</b><p>Sélectionnez une ligne pour consulter son diagnostic et ses preuves.</p></aside>;
  }

  const beginQualification = async () => {
    setCreating(true);
    setQualificationError("");
    try {
      await createAnomalyFromEvent(incident.id);
      go?.("coordination");
    } catch (error) {
      setQualificationError(error?.response?.data?.detail || "Impossible de créer le dossier de qualification.");
    } finally {
      setCreating(false);
    }
  };
  const copyCorrelationId = async () => {
    const success = await copyText(incident.source_event_id);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  };
  const evidenceFields = [incident.source_event_id, incident.hive_name, incident.signal_type, incident.observed_at, incident.projected_at];
  const completeness = Math.round((evidenceFields.filter(Boolean).length / evidenceFields.length) * 100);

  return <aside className="panel attention-inspector refined-incident-inspector">
    <header>
      <span className={`attention-inspector-icon ${tone(incident.severity)}`}><WarningCircle/></span>
      <div><small>INCIDENT SÉLECTIONNÉ</small><h2>{incident.event_type?.replaceAll("_", " ") || "Incident opérationnel"}</h2><p>{incident.hive_name || "Ruche non résolue"}</p></div>
      <Badge tone={tone(incident.severity)}>{incident.severity}</Badge>
    </header>

    <section className={`incident-inspector-summary ${tone(incident.severity)}`}>
      <small>LECTURE TECHNIQUE</small>
      <strong>{SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État global"}</strong>
      <p>{incident.reason_codes?.join(" · ") || "Aucun code de diagnostic détaillé."}</p>
    </section>

    <section className="attention-transition refined-attention-transition">
      <span><small>État précédent</small><b>{String(incident.previous_value ?? "—")}</b></span>
      <CaretRight/>
      <span><small>Nouvel état</small><b>{String(incident.new_value ?? "—")}</b></span>
    </section>

    <div className="incident-inspector-kpis">
      <article><small>Complétude de la preuve</small><b>{completeness}%</b><i><span style={{ width: `${completeness}%` }}/></i></article>
      <article><small>Durée de traitement</small><b>{durationLabel(incident.observed_at, incident.projected_at)}</b></article>
    </div>

    <dl className="attention-details refined-incident-details">
      <div><dt>Ruche</dt><dd>{incident.hive_name || "Non résolue"}</dd></div>
      <div><dt>Signal</dt><dd>{SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État global"}</dd></div>
      <div><dt>Observé à</dt><dd>{date(incident.observed_at)}</dd></div>
      <div><dt>Projeté à</dt><dd>{date(incident.projected_at)}</dd></div>
    </dl>

    <section className="attention-diagnostic refined-attention-diagnostic">
      <small>DIAGNOSTIC ENREGISTRÉ</small>
      {incident.reason_codes?.length
        ? incident.reason_codes.map((reason) => <span key={reason}><i/>{reason}</span>)
        : <p>Aucun code de diagnostic détaillé.</p>}
    </section>

    <section className="attention-reference refined-attention-reference">
      <small>ID DE CORRÉLATION</small>
      <div><code>{incident.source_event_id || "—"}</code><button type="button" onClick={copyCorrelationId} disabled={!incident.source_event_id}><Copy size={14}/>{copied ? "Copié" : "Copier"}</button></div>
    </section>

    <section className="incident-next-action">
      <small>ACTION CONSEILLÉE</small>
      <b>{incident.severity === "CRITICAL" ? "Qualifier immédiatement l’anomalie" : "Examiner la preuve avant qualification"}</b>
      <p>La qualification crée un dossier de coordination sans modifier directement l’état projeté du Twin.</p>
    </section>

    <div className="incident-inspector-actions">
      <button type="button" className="btn primary full" onClick={beginQualification} disabled={creating}>{creating ? "Création du dossier…" : "Qualifier cette anomalie"}<CaretRight/></button>
      {qualificationError && <p className="attention-error">{qualificationError}</p>}
      <button type="button" className="btn secondary full" onClick={() => openEvent(incident.source_event_id)} disabled={!incident.source_event_id}>Ouvrir la traçabilité <CaretRight/></button>
    </div>
  </aside>;
}

function DecisionInspector({ decision, openEvent }) {
  if (!decision) return <aside className="panel attention-inspector empty"><ListChecks/><b>Aucune décision sélectionnée</b><p>Sélectionnez une ligne pour afficher les preuves de décision.</p></aside>;
  const localDecisions = Object.entries(decision.local_decisions || {});
  const severeLocal = localDecisions.filter(([, item]) => String(item.severity || "").toUpperCase() !== "NORMAL").length;
  return <aside className="panel attention-inspector decision-inspector refined-decision-inspector">
    <header><span className={`attention-inspector-icon ${tone(decision.global_severity)}`}><ShieldCheck/></span><div><small>DÉCISION SÉLECTIONNÉE</small><h2>{decision.hive_name || "Ruche"}</h2></div><Badge tone={tone(decision.global_severity)}>{decision.global_severity}</Badge></header>
    <section className={`decision-summary ${tone(decision.global_severity)}`}><small>ÉTAT OPÉRATIONNEL PRODUIT</small><strong>{decision.global_severity}</strong><p>{decision.primary_reasons?.join(" · ") || "Aucune anomalie bloquante."}</p></section>
    <div className="decision-mini-kpis">
      <article><small>Domaines évalués</small><b>{localDecisions.length}</b></article>
      <article><small>Décisions à surveiller</small><b>{severeLocal}</b></article>
      <article><small>Horodatage</small><b>{date(decision.evaluated_at)}</b></article>
    </div>
    <div className="local-decision-list decision-local-grid"><span className="section-kicker">DÉCISIONS LOCALES</span>{localDecisions.length ? localDecisions.map(([domain, item]) => <article key={domain} className={tone(item.severity)}><span><small>{domain.toUpperCase()}</small><b>{item.state}</b></span><Badge tone={tone(item.severity)}>{item.severity}</Badge></article>) : <p>Aucune sous-décision enregistrée.</p>}</div>
    <dl className="attention-details decision-details-grid">
      <div><dt>Politique</dt><dd>{decision.policy_version || "—"}</dd></div>
      <div><dt>Évaluée à</dt><dd>{date(decision.evaluated_at)}</dd></div>
      <div><dt>Observée à</dt><dd>{date(decision.observed_at)}</dd></div>
      <div><dt>Événement source</dt><dd>{decision.source_event_id || "—"}</dd></div>
    </dl>
    <section className="decision-proof-callout">
      <small>LECTURE CONSEILLÉE</small>
      <p>Utilisez la preuve complète pour vérifier la chronologie, les observations et les sous-décisions ayant conduit à cet état.</p>
    </section>
    <button type="button" className="btn primary full decision-open-proof" onClick={() => openEvent(decision.source_event_id)} disabled={!decision.source_event_id}>Voir la preuve complète <CaretRight/></button>
  </aside>;
}

export function OperationalPoliciesPage({ data, go }) {
  const policies = Array.isArray(data.policies) ? data.policies : [];
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("ALL");
  const [sort, setSort] = useState("name");
  const [selectedId, setSelectedId] = useState(null);
  const [activeStage, setActiveStage] = useState("LOCAL");
  const [focusInspector, setFocusInspector] = useState(false);
  const familyOf = (policy) => String(policy?.id || "").toUpperCase().includes("AGGREGATION") ? "AGGREGATION" : "LOCAL";
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const visible = policies
    .filter((policy) => family === "ALL" || familyOf(policy) === family)
    .filter((policy) => !normalizedQuery || searchable(
      policy.id, policy.description, policy.version, policy.inputs, policy.outputs,
    ).includes(normalizedQuery))
    .sort((left, right) => sort === "rules"
      ? Number(right.rules || 0) - Number(left.rules || 0)
      : sort === "version"
        ? String(right.version || "").localeCompare(String(left.version || ""), "fr")
        : String(left.id || "").localeCompare(String(right.id || ""), "fr"));
  const selected = visible.find((policy) => policy.id === selectedId) || visible[0] || null;
  const totalRules = policies.reduce((sum, policy) => sum + Number(policy.rules || 0), 0);
  const uniqueInputs = new Set(policies.flatMap((policy) => Array.isArray(policy.inputs) ? policy.inputs : [])).size;
  const uniqueOutputs = new Set(policies.flatMap((policy) => Array.isArray(policy.outputs) ? policy.outputs : [])).size;
  const versions = new Set(policies.map((policy) => policy.version).filter(Boolean)).size;
  const localPolicies = policies.filter((policy) => familyOf(policy) === "LOCAL").length;
  const aggregationPolicies = policies.filter((policy) => familyOf(policy) === "AGGREGATION").length;

  const chainStages = [
    { id: "INPUT", icon: Broadcast, eyebrow: "ENTRÉE", title: "Signaux admissibles", description: `${uniqueInputs} entrées métier disponibles dans les contrats.` },
    { id: "LOCAL", icon: ListChecks, eyebrow: "DÉCISIONS LOCALES", title: "Énergie · Position · Couvercle", description: `${localPolicies} modèles évaluent séparément les domaines opérationnels.` },
    { id: "AGGREGATION", icon: Cube, eyebrow: "AGRÉGATION", title: "Priorité de gravité", description: `${aggregationPolicies} modèle consolide les sévérités locales.` },
    { id: "OUTPUT", icon: ShieldCheck, eyebrow: "SORTIE", title: "État opérationnel", description: `${uniqueOutputs} sorties alimentent la décision et la projection du Twin.` },
  ];
  const activeChainStage = chainStages.find((stage) => stage.id === activeStage) || chainStages[1];
  const ActiveChainIcon = activeChainStage.icon;

  return <>
    <PageHeader
      eyebrow="PILIER 2 - TABLES DE DÉCISION"
      title="Politiques opérationnelles"
      subtitle="Catalogue gouverné des modèles déclaratifs, de leurs contrats d’entrée et de leurs sorties opérationnelles."
      actions={<div className="policy-header-actions">
        <button type="button" className={`btn secondary ${focusInspector ? "active" : ""}`} onClick={() => setFocusInspector((current) => !current)}><Focus/> {focusInspector ? "Quitter le focus" : "Mode focus"}</button>
        <button type="button" className="btn secondary policy-simulation-action" onClick={() => go?.("simulation")}><Flask/> Tester un scénario</button>
      </div>}
    />

    <div className="metric-row operational-metrics policy-metrics refined-policy-metrics">
      <Metric icon={Cube} label="Modèles actifs" value={policies.length} sub={`${localPolicies} locaux · ${aggregationPolicies} agrégation`} tone="purple"/>
      <Metric icon={ListChecks} label="Règles déclarées" value={totalRules} sub="Toutes les tables actives" tone="green"/>
      <Metric icon={SlidersHorizontal} label="Vocabulaire métier" value={uniqueInputs + uniqueOutputs} sub={`${uniqueInputs} entrées · ${uniqueOutputs} sorties`} tone="blue"/>
      <Metric icon={ShieldCheck} label="Versions actives" value={versions} sub="Politiques exécutables" tone="orange"/>
    </div>

    <section className="policy-insight-strip">
      <article><small>Décisions locales</small><strong>{localPolicies}</strong><p>Modèles spécialisés par domaine opérationnel.</p></article>
      <article><small>Agrégation</small><strong>{aggregationPolicies}</strong><p>Consolidation finale selon la priorité de gravité.</p></article>
      <article><small>Couverture déclarée</small><strong>{totalRules ? `${Math.round((policies.length / totalRules) * 100)}%` : "—"}</strong><p>Rapport entre modèles actifs et règles déclarées.</p></article>
    </section>

    <section className="panel policy-dependency-map refined-policy-map">
      <div className="panel-head policy-map-head">
        <div><span className="section-kicker">CHAÎNE DE DÉCISION</span><span className="live-dot">Modèles disponibles</span></div>
        <Badge tone="neutral">LECTURE SEULE</Badge>
      </div>
      <div className="policy-chain refined-policy-chain">
        {chainStages.map((stage, index) => {
          const Icon = stage.icon;
          return <div className="policy-chain-fragment" key={stage.id}>
            <button type="button" className={activeStage === stage.id ? "active" : ""} onClick={() => setActiveStage(stage.id)}>
              <Icon/>
              <span><small>{stage.eyebrow}</small><b>{stage.title}</b></span>
            </button>
            {index < chainStages.length - 1 && <CaretRight/>}
          </div>;
        })}
      </div>
      <div className="policy-chain-detail">
        <span className="policy-chain-detail-icon"><ActiveChainIcon size={19}/></span>
        <div><small>{activeChainStage.eyebrow}</small><b>{activeChainStage.title}</b><p>{activeChainStage.description}</p></div>
      </div>
    </section>

    <section className={`policy-workspace refined-policy-workspace ${focusInspector ? "inspector-focus" : ""}`}>
      <div className="panel policy-catalog refined-policy-catalog">
        <div className="policy-catalog-intro">
          <div><span className="section-kicker">CATALOGUE DES MODÈLES</span><h2>Contrats et tables de décision</h2><p>Explorez les modèles déployés, leurs entrées, leurs sorties et leur version active.</p></div>
          <div className="policy-catalog-stats"><span>{visible.length} visibles</span><span>{totalRules} règles</span><span>{versions} version{versions > 1 ? "s" : ""}</span></div>
        </div>
        <div className="attention-toolbar policy-toolbar refined-policy-toolbar">
          <label className="attention-search"><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Modèle, entrée, sortie ou version…"/></label>
          <div className="attention-segments" aria-label="Filtrer les modèles">
            {[["ALL", "Tous"], ["LOCAL", "Décisions locales"], ["AGGREGATION", "Agrégation"]].map(([value, label]) => <button type="button" className={family === value ? "active" : ""} key={value} onClick={() => setFamily(value)}>{label}</button>)}
          </div>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les modèles"><option value="name">Nom du modèle</option><option value="rules">Nombre de règles</option><option value="version">Version</option></select></label>
        </div>
        <div className="policy-catalog-head"><span>Modèle</span><span>Contrat d’entrée</span><span>Contrat de sortie</span><span>Règles</span><span>Version</span><span/></div>
        <div className="policy-catalog-rows refined-policy-rows">
          {visible.map((policy) => <button type="button" className={`policy-catalog-row ${selected?.id === policy.id ? "selected" : ""}`} key={policy.id} onClick={() => setSelectedId(policy.id)}>
            <span className={`policy-model-icon ${familyOf(policy).toLowerCase()}`}><Cube/></span>
            <span><b>{policy.id}</b><small>{policy.description}</small></span>
            <span className="policy-tags">{(policy.inputs || []).map((input) => <code key={input}>{input}</code>)}</span>
            <span className="policy-tags outputs">{(policy.outputs || []).map((output) => <code key={output}>{output}</code>)}</span>
            <strong>{policy.rules}</strong>
            <Badge tone="ok">{policy.version}</Badge>
            <CaretRight/>
          </button>)}
          {!visible.length && <EmptyOperationalState title="Aucun modèle correspondant" text="Modifiez la recherche ou la famille de décision."/>}
        </div>
        <footer className="attention-list-footer"><b>{visible.length}</b> modèle{visible.length > 1 ? "s" : ""} affiché{visible.length > 1 ? "s" : ""}<span>{policies.length} au total</span></footer>
      </div>
      <PolicyInspector policy={selected} family={selected ? familyOf(selected) : null} go={go}/>
    </section>
  </>;
}

function PolicyInspector({ policy, family, go }) {
  const [copied, setCopied] = useState(false);
  if (!policy) return <aside className="panel attention-inspector empty"><Cube/><b>Aucun modèle sélectionné</b><p>Sélectionnez une politique pour afficher son contrat.</p></aside>;
  const inputs = Array.isArray(policy.inputs) ? policy.inputs : [];
  const outputs = Array.isArray(policy.outputs) ? policy.outputs : [];
  const contract = JSON.stringify({
    model: policy.id,
    version: policy.version,
    family,
    inputs,
    outputs,
    rules: policy.rules,
  }, null, 2);
  const copyContract = async () => {
    const ok = await copyText(contract);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1400);
  };
  const downloadContract = () => downloadTextFile(`ibee-policy-${policy.id}.txt`, [
    `I-BEE — Politique ${policy.id}`,
    `Version : ${policy.version}`,
    `Famille : ${family === "AGGREGATION" ? "Agrégation" : "Décision locale"}`,
    `Règles : ${policy.rules}`,
    `Entrées : ${inputs.join(", ") || "—"}`,
    `Sorties : ${outputs.join(", ") || "—"}`,
    "",
    policy.description || "",
  ].join("\n"));

  return <aside className="panel policy-inspector refined-policy-inspector">
    <header>
      <span className={`attention-inspector-icon ${family === "AGGREGATION" ? "warn" : "ok"}`}><Cube/></span>
      <div><small>MODÈLE SÉLECTIONNÉ</small><h2>{policy.id}</h2></div>
      <Badge tone="ok">ACTIF</Badge>
    </header>
    <section className="policy-version refined-policy-version">
      <span><small>VERSION DÉPLOYÉE</small><strong>{policy.version}</strong></span>
      <span><small>FAMILLE</small><strong>{family === "AGGREGATION" ? "Agrégation" : "Décision locale"}</strong></span>
      <span><small>RÈGLES</small><strong>{policy.rules}</strong></span>
    </section>
    <p className="policy-description">{policy.description}</p>
    <div className="policy-inspector-actions">
      <button type="button" onClick={copyContract}><Copy size={15}/>{copied ? "Contrat copié" : "Copier le contrat"}</button>
      <button type="button" onClick={downloadContract}><Download size={15}/> Télécharger</button>
    </div>
    <section className="policy-contract refined-policy-contract">
      <header><span>Entrées</span><CaretRight/><span>Sorties</span></header>
      <div><span>{inputs.map((input) => <code key={input}>{input}</code>)}</span><i/><span>{outputs.map((output) => <code key={output}>{output}</code>)}</span></div>
    </section>
    <section className="policy-rule-summary refined-policy-rule-summary">
      <span className="section-kicker">CONTENU DÉCLARÉ</span>
      <div><ListChecks/><span><b>{policy.rules} règles</b><small>Évaluées par la table de décision</small></span></div>
      <p>Le catalogue expose le contrat et la version active sans permettre une modification directe du modèle déployé.</p>
    </section>
    <section className="policy-governance-note"><ShieldCheck size={16}/><span>La simulation utilise une copie isolée du contrat actif.</span></section>
    <button type="button" className="btn primary full" onClick={() => go?.("simulation")}><Flask/> Évaluer dans la simulation</button>
  </aside>;
}

export function OperationalTwinsPage({ data, go, open3DSupervision, initialPresentationMode = "list", presentationLaunchToken = 0 }) {
  const [beekeeper, setBeekeeper] = useState("all");
  const [fleetSeverity, setFleetSeverity] = useState("ALL");
  const [fleetQuery, setFleetQuery] = useState("");
  const [presentationMode, setPresentationMode] = useState(
    initialPresentationMode === "3d" ? "3d" : "list",
  );
  const [threeDEnabled, setThreeDEnabled] = useState(() => localStorage.getItem(THREE_D_PREFERENCE_KEY) !== "false");
  const [isFleetFullscreen, setIsFleetFullscreen] = useState(false);

  useEffect(() => {
    const enabled = localStorage.getItem(THREE_D_PREFERENCE_KEY) !== "false";
    setThreeDEnabled(enabled);
    setPresentationMode(enabled && initialPresentationMode === "3d" ? "3d" : "list");
    setIsFleetFullscreen(false);
  }, [initialPresentationMode, presentationLaunchToken]);
  const [focusedHiveId, setFocusedHiveId] = useState(null);
  const [isTwinSceneLoading, setIsTwinSceneLoading] = useState(false);
  const [focusedTwinActions, setFocusedTwinActions] = useState(null);
  const beekeeperOf = (twin) => twin.beekeeper_name || twin.apiculteur_name || twin.owner_name || "Mohamed Moutaoikil";
  const apiaryOf = (twin) => twin.apiary_name || twin.rucher_name || twin.apiary || `Rucher - ${beekeeperOf(twin)}`;
  const twins = operational ? operationalDashboardData().twins : uniqueOperationalTwins(data.twins);
  const matchesFleet = (twin) => {
    const query = fleetQuery.trim().toLocaleLowerCase("fr");
    const matchesBeekeeper = beekeeper === "all" || apiaryOf(twin) === beekeeper;
    const matchesSeverity = fleetSeverity === "ALL" || String(twin.global_severity || "").toUpperCase() === fleetSeverity;
    return matchesBeekeeper && matchesSeverity && (!query || searchable(twin.hive_name, apiaryOf(twin), beekeeperOf(twin), twin.global_severity).includes(query));
  };
  const filteredTwins = twins.filter(matchesFleet);
  const focusedTwin = twins.find((twin) => twin.hive_id === focusedHiveId);
  const openFleetTwin = (hiveId) => {
    setFocusedTwinActions(null);
    setFocusedHiveId(hiveId);
    setIsFleetFullscreen(true);
    setIsTwinSceneLoading(true);
    window.setTimeout(() => setIsTwinSceneLoading(false), 420);
  };
  const closeFleetFullscreen = () => {
    setFocusedTwinActions(null);
    setFocusedHiveId(null);
    setIsTwinSceneLoading(false);
    setIsFleetFullscreen(false);
  };

  return <><PageHeader
    eyebrow="SUPERVISION OPÉRATIONNELLE"
    title="Supervision d’un rucher"
    subtitle="Choisissez la liste fiable par défaut ou ouvrez la scène 3D interactive pour explorer les projections."
    actions={<>
      <div className="twin-presentation-switcher" role="group" aria-label="Mode de présentation des ruches">
        <button
          type="button"
          className={presentationMode === "3d" ? "active" : ""}
          onClick={() => {
            if (!threeDEnabled || presentationMode === "3d") return;
            open3DSupervision?.();
          }}
          aria-pressed={presentationMode === "3d"}
          disabled={!threeDEnabled}
          title={!threeDEnabled ? "La vue 3D est désactivée dans Compte et paramètres" : "Ouvrir la vue 3D interactive"}
        >
          <Cube size={16}/> {threeDEnabled ? "3D interactive" : "3D désactivée"}
        </button>
        <button
          type="button"
          className={presentationMode === "list" ? "active" : ""}
          onClick={() => setPresentationMode("list")}
          aria-pressed={presentationMode === "list"}
        >
          <ListChecks size={16}/> Liste
        </button>
      </div>
      {presentationMode === "3d" && <button type="button" className="btn secondary" onClick={() => setIsFleetFullscreen(true)} disabled={!data.twins.length}><ArrowsOut/> Agrandir le rucher</button>}
    </>}
  />
    {twins.length ? <>{!isFleetFullscreen && (presentationMode === "3d" ? <OperationalTwinFleetWorkspace twins={twins} beekeeper={beekeeper} severity={fleetSeverity} query={fleetQuery} beekeeperOf={beekeeperOf} apiaryOf={apiaryOf} onBeekeeperChange={setBeekeeper} onSeverityChange={setFleetSeverity} onQueryChange={setFleetQuery} onSelectHive={openFleetTwin} onExpand={() => setIsFleetFullscreen(true)}/> : <ProjectedTwinsExplorer
      twins={filteredTwins}
      totalCount={twins.length}
      operational={operational}
      beekeeper={beekeeper}
      severity={fleetSeverity}
      query={fleetQuery}
      beekeeperOf={beekeeperOf}
      onQueryChange={setFleetQuery}
      onSeverityChange={setFleetSeverity}
      onClearBeekeeper={() => setBeekeeper("all")}
      onSelectHive={openFleetTwin}
    />)}</> : <EmptyOperationalState title="Aucun Operational Twin" text="La projection cree un Twin apres la premiere decision fiable."/>}
    {isFleetFullscreen && <section
      className={`fleet-fullscreen ${focusedTwin ? "drilldown" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Vue 3D agrandie de la flotte"
    >
      <header>
        <div className={focusedTwin ? "fleet-drilldown-title" : undefined}>
          <span className="section-kicker">{focusedTwin ? "SUPERVISION OPÉRATIONNELLE" : "SUPERVISION DU RUCHER"}</span>
          <h2>{focusedTwin ? focusedTwin.hive_name : beekeeper === "all" ? "Tous les ruchers" : beekeeper}</h2>
          {!focusedTwin ? (
            <p>Filtrez les ruches, comparez leurs états puis ouvrez leur fiche détaillée.</p>
          ) : null}
        </div>
        <div className={`fleet-fullscreen-actions ${focusedTwin ? "is-drilldown-minimal" : ""}`}>
          {focusedTwin ? (
            <button
              type="button"
              className="fleet-header-action back"
              onClick={() => {
                setFocusedTwinActions(null);
                setFocusedHiveId(null);
              }}
            >
              <ArrowLeft />
              <span>Retour au rucher</span>
            </button>
          ) : (
            <button
              type="button"
              className="fleet-header-action reduce"
              onClick={closeFleetFullscreen}
            >
              <ArrowsIn />
              <span>Réduire</span>
            </button>
          )}
        </div>
      </header>
      {focusedTwin ? <>
        <FleetTwinDrilldown
          key={focusedTwin.hive_id}
          twin={focusedTwin}
          onActionsReady={setFocusedTwinActions}
          comparisonTwins={twins}
        />
        {isTwinSceneLoading && <div className="fleet-drilldown-loading" role="status"><Cube size={30}/><strong>Chargement de la scène Unity</strong><span>Préparation de la fiche {focusedTwin.hive_name}</span></div>}
      </> : <OperationalTwinFleetWorkspace
        twins={twins}
        beekeeper={beekeeper}
        severity={fleetSeverity}
        query={fleetQuery}
        beekeeperOf={beekeeperOf}
        apiaryOf={apiaryOf}
        onBeekeeperChange={setBeekeeper}
        onSeverityChange={setFleetSeverity}
        onQueryChange={setFleetQuery}
        onSelectHive={openFleetTwin}
        fullscreen
      />}
    </section>}
  </>;
}

export function OperationalTwinDetailPage({ data, selectedHiveId, go }) {
  const detailTwins = operational ? operationalDashboardData().twins : data.twins;
  const twin = detailTwins.find((item) => item.hive_id === selectedHiveId) || detailTwins[0];
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const [annotations, setAnnotations] = useState([]);
  const [annotationError, setAnnotationError] = useState("");
  const [twinActions, setTwinActions] = useState(null);
  const [detailOpenedAt] = useState(() => new Date());
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    let active = true;
    setAnnotations([]);
    setAnnotationError("");
    if (!twin?.hive_id) return undefined;
    getOperationalTwinAnnotations(twin.hive_id)
      .then((payload) => {
        if (active) setAnnotations(payload.annotations || []);
      })
      .catch(() => {
        if (active) setAnnotationError("Les annotations partagées sont momentanément indisponibles.");
      });
    return () => {
      active = false;
      setTwinActions(null);
    };
  }, [twin?.hive_id]);

  const saveAnnotation = async (annotation) => {
    if (!twin?.hive_id) return;
    try {
      const saved = await createOperationalTwinAnnotation(twin.hive_id, annotation);
      setAnnotations((current) => [saved, ...current]);
      setAnnotationError("");
      setAnnotationOpen(false);
    } catch {
      setAnnotationError("L’annotation n’a pas pu être enregistrée dans I-BEE.");
    }
  };

  if (!twin) {
    return <><PageHeader eyebrow="OPERATIONAL TWIN" title="Aucun Twin disponible" subtitle="La premiere projection fiable creera cet etat."/><EmptyOperationalState title="Etat absent" text="Aucune ruche operationnelle n'est encore projetee."/></>;
  }

  const author = user?.full_name || user?.name || user?.email || "Superviseur I-BEE";
  const signals = twin.signals || [];
  const attentionSignals = signals.filter((signal) => ["WARNING", "CRITICAL", "DEGRADED"].includes(String(signal.local_severity || "").toUpperCase()));
  const attentionCount = attentionSignals.length;
  const latestEvent = (twin.events || []).find((event) => (event.reason_codes || []).length) || twin.events?.[0];
  const primarySignal = attentionSignals[0] || signals[0];
  const primaryReason = latestEvent?.reason_codes?.[0]
    || primarySignal?.local_state
    || "Aucune anomalie opérationnelle";
  const stateSince = latestEvent?.observed_at || primarySignal?.last_changed_at || twin.last_observed_at;

  return <>
  <PageHeader
  eyebrow="DÉTAIL OPÉRATIONNEL DE LA RUCHE"
  title={
    <>
      <span>{twin.hive_name}</span>
      <Badge tone={tone(twin.global_severity)}>
        {twin.global_severity}
      </Badge>
    </>
  }
  subtitle={`Responsable : ${twin.beekeeper_name || "non renseigné"} · État construit uniquement à partir d'observations IoT admises.`}
/>

    <section className="single-hive-decision-cards" aria-label="Résumé de la décision opérationnelle">
      <article className={`single-hive-decision-card cause ${tone(twin.global_severity)}`}>
        <span className="single-hive-decision-icon"><WarningCircle size={20}/></span>
        <div><small>CAUSE PRINCIPALE</small><b>{primaryReason.replaceAll("_", " ")}</b><p>{primarySignal ? `${SIGNAL_LABELS[primarySignal.signal_type] || primarySignal.signal_type} · ${String(primarySignal.current_state ?? "—")}` : "Aucun signal contributif"}</p></div>
      </article>
      <article className="single-hive-decision-card">
        <span className="single-hive-decision-icon"><Clock size={20}/></span>
        <div><small>DANS CET ÉTAT DEPUIS</small><b>{durationLabel(stateSince, detailOpenedAt)}</b><p>Depuis la dernière transition retenue</p></div>
      </article>
      <article className="single-hive-decision-card">
        <span className="single-hive-decision-icon"><Broadcast size={20}/></span>
        <div><small>DERNIÈRE ACTUALISATION</small><b>{date(twin.last_projected_at || twin.last_observed_at)}</b><p>Projection issue d'une observation admise</p></div>
      </article>
      <article className="single-hive-decision-card contributors">
        <span className="single-hive-decision-icon"><Gear size={20}/></span>
        <div><small>SIGNAUX CONTRIBUTIFS</small><b>{attentionCount}</b><p>{attentionCount ? "Synthèse affichée dans la vue Twin" : "Aucun écart à traiter"}</p></div>
      </article>
    </section>

    <FleetTwinDrilldown
  key={twin.hive_id}
  twin={twin}
  onActionsReady={setTwinActions}
  comparisonTwins={data.twins}
  annotationSlot={
    <HiveAnnotations
      annotations={annotations}
      error={annotationError}
      onAdd={() => setAnnotationOpen(true)}
      compact
    />
  }
  onAddAnnotation={() => setAnnotationOpen(true)}
  onOpenSimulation={() => go("simulation")}
/>

    {annotationOpen && <AnnotationDialog hiveName={twin.hive_name} author={author} onClose={() => setAnnotationOpen(false)} onSave={saveAnnotation}/>}
  </>;
}

export function OperationalSimulationPage({ go, data }) {
  return <><PageHeader eyebrow="LABORATOIRE BIOLOGIQUE" title="Simulation isolée" subtitle="Évaluez un payload biologique réel, sans modifier le Twin opérationnel ni les incidents." actions={<button className="btn secondary" onClick={() => go("twins")}>Retour aux Twins</button>}/>
    <SimulationLauncherCard twins={data?.twins || []} />
  </>;
}
