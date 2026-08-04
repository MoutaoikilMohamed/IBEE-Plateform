import { useEffect, useRef, useState } from "react";
import { SimulationLauncherCard } from "../../features/simulation";
import BiologicalObservationPanel from "../../features/biologicalState/BiologicalObservationPanel";
import { ArrowUpDown, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Focus, GripVertical, KeyRound, Layers3, LayoutGrid, List as ListIcon, LogOut, MonitorCog, RotateCcw, Search, UserRoundCheck, Users } from "lucide-react";
import UnityOperationalTwinScene from "../../features/unity/UnityOperationalTwinScene";
import OperationalTwinFleetWorkspace from "../../features/operationalTwin/OperationalTwinFleetWorkspace";
import ProjectedTwinsExplorer from "../../features/operationalTwin/ProjectedTwinsExplorer";
import "../../features/operationalTwin/operationalTwinDrilldown.css";
import "../../features/operationalTwin/operationalTwinImmersive.css";
import useAuthStore from "../../store/useAuthStore";
import { createOperationalTwinAnnotation, getOperationalTwinAnnotations, getRecentSimulations } from "../../api/operationalTechnician";
import { createAnomalyFromEvent } from "../../api/incidentCoordination";
import TwinIncidentPanel from "../../features/coordination/TwinIncidentPanel";
import TwinConversationDock from "../../features/coordination/TwinConversationDock";
import VerificationRequestModal from "../../features/coordination/VerificationRequestModal";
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
import "../../features/operationalTwin/operationalTwinLayout.css";
import {
  ArrowLeft, ArrowsIn, ArrowsOut, Bell, Broadcast, CaretRight, Clock, Cube, Flask, Gear, House,
  FileText, ListChecks, NotePencil, Pause, Play, Pulse, ShieldCheck, SlidersHorizontal, WarningCircle, X,
} from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";

const SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Température",
  LID_CLOSED: "Humidité",
  MAIN_POWER_PRESENT: "Poids",
  BACKUP_POWER_AVAILABLE: "GPS",
  INSIDE_GEOFENCE: "Qualité transmission",
};

const ANNOTATION_CATEGORIES = [
  ["OBSERVATION", "Observation"],
  ["ACTION_REQUISE", "Action requise"],
  ["INFORMATION", "Information"],
  ["INSPECTION", "Inspection"],
];

const ANNOTATION_VISIBILITIES = [
  ["APICULTEUR_TECHNICIEN", "Apiculteur et technicien"],
  ["TECHNICIEN", "Technicien uniquement"],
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

function replayValue(value) {
  if (value === true || String(value).toLowerCase() === "true") return true;
  if (value === false || String(value).toLowerCase() === "false") return false;
  return value;
}

function eventTime(event) {
  return new Date(event.observed_at || event.projected_at || 0).getTime();
}

function filterReplayEvents(events, period) {
  if (period === "ALL") return events || [];
  const latest = Math.max(...(events || []).map(eventTime));
  if (!Number.isFinite(latest)) return [];
  const duration = period === "24H" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return (events || []).filter((event) => eventTime(event) >= latest - duration);
}

function buildReplayFrames(twin, replayEvents = twin?.events || []) {
  const events = [...replayEvents].sort((left, right) => eventTime(left) - eventTime(right));
  if (!events.length) return [];

  const signalState = Object.fromEntries((twin.signals || []).map((signal) => [signal.signal_type, {
    value: replayValue(signal.current_state),
    severity: signal.local_severity || "NORMAL",
    acquisition_status: signal.acquisition_status || "OK",
  }]));

  let globalSeverity = twin.global_severity || "NORMAL";
  for (const event of [...events].reverse()) {
    if (event.signal_type && event.previous_value != null && signalState[event.signal_type]) {
      signalState[event.signal_type] = {
        ...signalState[event.signal_type],
        value: replayValue(event.previous_value),
        severity: "NORMAL",
      };
    }
    if (event.event_type === "GLOBAL_SEVERITY_CHANGED" && event.previous_value) {
      globalSeverity = event.previous_value;
    }
  }

  const copySignals = () => Object.fromEntries(
    Object.entries(signalState).map(([key, value]) => [key, { ...value }]),
  );
  const firstEvent = events[0];
  const frames = [{
    id: "replay-initial",
    timestamp: firstEvent.observed_at || firstEvent.projected_at,
    title: "État initial reconstitué",
    detail: "Point de départ avant les changements enregistrés",
    severity: globalSeverity,
    signals: copySignals(),
  }];

  const groups = new Map();
  events.forEach((event) => {
    const key = event.projection_id || event.source_event_id || `event-${event.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  });

  groups.forEach((group, key) => {
    const descriptions = [];
    group.forEach((event) => {
      if (event.signal_type && signalState[event.signal_type]) {
        signalState[event.signal_type] = {
          ...signalState[event.signal_type],
          value: replayValue(event.new_value),
          severity: event.severity || signalState[event.signal_type].severity,
        };
        descriptions.push(`${SIGNAL_LABELS[event.signal_type] || event.signal_type} : ${event.new_value}`);
      }
      if (event.event_type === "GLOBAL_SEVERITY_CHANGED") {
        globalSeverity = event.new_value || event.severity || globalSeverity;
        descriptions.push(`État global : ${globalSeverity}`);
      } else if (event.event_type === "TWIN_INITIALIZED") {
        globalSeverity = event.severity || globalSeverity;
        descriptions.push("Twin opérationnel initialisé");
      }
    });
    const representative = group[group.length - 1];
    frames.push({
      id: key,
      timestamp: representative.observed_at || representative.projected_at,
      title: descriptions[0] || representative.event_type.replaceAll("_", " "),
      detail: descriptions.slice(1).join(" · ") || representative.reason_codes?.join(" · ") || "Transition opérationnelle persistée",
      severity: globalSeverity,
      signals: copySignals(),
    });
  });

  return frames;
}

function replaySensorStates(frame) {
  if (!frame) return {};
  return Object.fromEntries(Object.entries(frame.signals).map(([signalType, signal]) => [signalType, {
    state: signal.acquisition_status !== "OK" ? "unavailable" : String(signal.severity || "NORMAL").toLowerCase(),
  }]));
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
        {onPeriodChange && <label>Période<select value={period} onChange={(event) => onPeriodChange(event.target.value)}><option value="24H">24 h</option><option value="7D">7 jours</option><option value="ALL">Historique</option></select></label>}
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
    <footer><Badge tone={tone(frame.severity)}>{frame.severity}</Badge><span>Étape {index + 1} sur {frames.length}</span><small>Lecture historique uniquement, sans impact sur le Twin courant</small></footer>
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
    visibility: "APICULTEUR_TECHNICIEN",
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

export function FleetTwinDrilldown({ twin, onOpenCoordination, onActionsReady, annotationSlot = null, onAddAnnotation = null, readOnly = false }) {
  const signals = twin.signals || [];
  const [selectedSignal, setSelectedSignal] = useState(signals[0]?.signal_type || null);
  const [signalsCollapsed, setSignalsCollapsed] = useState(
    () => localStorage.getItem("ibee.twin-signals.collapsed") === "true",
  );
  const [signalsWidth, setSignalsWidth] = useState(
    () => Number(localStorage.getItem("ibee.twin-signals.width")) || 286,
  );
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayPeriod, setReplayPeriod] = useState("ALL");
  const [conversationSummary, setConversationSummary] = useState({ conversations: [], messageCount: 0 });
  const [conversationDockOpen, setConversationDockOpen] = useState(false);
  const [verificationContext, setVerificationContext] = useState(null);
  const [sceneExpanded, setSceneExpanded] = useState(false);
  const signalsResizeRef = useRef(null);

  const replayFrames = buildReplayFrames(twin, filterReplayEvents(twin.events, replayPeriod));
  const activeSignal = signals.find((signal) => signal.signal_type === selectedSignal) || signals[0];
  const replayFrame = replayOpen ? replayFrames[replayIndex] : null;
  const sensorStates = replayFrame
    ? replaySensorStates(replayFrame)
    : Object.fromEntries(signals.map((signal) => [signal.signal_type, {
      state: signal.acquisition_status !== "OK"
        ? "unavailable"
        : String(signal.local_severity || "NORMAL").toLowerCase(),
    }]));
  const displayedSeverity = replayFrame?.severity || twin.global_severity;

  useEffect(() => {
    setSelectedSignal(signals[0]?.signal_type || null);
  }, [twin.hive_id]);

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
      const nextWidth = Math.max(238, Math.min(440, session.width + event.clientX - session.x));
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
    setSignalsWidth((current) => Math.max(238, Math.min(440, current + delta)));
  };

  useEffect(() => {
    onActionsReady?.({
      replayOpen,
      canReplay: replayFrames.length > 0,
      toggleReplay: () => {
        setReplayIndex(0);
        setReplayPlaying(false);
        setReplayOpen((current) => !current);
      },
      closeReplay: () => {
        setReplayOpen(false);
        setReplayPlaying(false);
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
    className={`fleet-twin-drilldown ${signalsCollapsed ? "signals-collapsed" : ""} ${sceneExpanded ? "scene-expanded" : ""}` }
    style={{ "--twin-signals-width": `${signalsWidth}px` }}
    aria-label={`Twin détaillé de ${twin.hive_name}`}
  >
    <aside className="fleet-twin-signals">
      {signalsCollapsed ? <div className="fleet-twin-signals-rail">
        <button
          type="button"
          onClick={() => setSignalsCollapsed(false)}
          aria-label="Développer les signaux"
          title="Développer les signaux"
        ><ChevronRight size={18}/></button>
        <Cube size={20}/>
        <b>{signals.length}</b>
        <span>Signaux</span>
      </div> : <>
        <header className="fleet-twin-signals-head">
          <span className="fleet-twin-signals-icon"><Cube size={19}/></span>
          <div>
            <span className="section-kicker">OPERATIONAL TWIN</span>
            <h2>{twin.hive_name}</h2>
          </div>
          <div className="fleet-twin-panel-actions">
            <button
              type="button"
              onClick={() => setSignalsWidth(286)}
              aria-label="Réinitialiser la largeur"
              title="Réinitialiser la largeur"
            ><RotateCcw size={15}/></button>
            <button
              type="button"
              onClick={() => setSignalsCollapsed(true)}
              aria-label="Réduire les signaux"
              title="Réduire le panneau"
            ><ChevronLeft size={17}/></button>
          </div>
        </header>

        <div className="fleet-twin-signals-scroll">
          <div className="fleet-twin-status">
            <Badge tone={tone(displayedSeverity)}>{displayedSeverity}</Badge>
            <span><small>Révision</small><b>{twin.revision}</b></span>
            <span><small>Politique</small><b>{twin.policy_version || "—"}</b></span>
          </div>

          <div className="fleet-twin-selected-summary">
            <small>SIGNAL SÉLECTIONNÉ</small>
            <b>{SIGNAL_LABELS[activeSignal?.signal_type] || activeSignal?.signal_type || "Aucun signal"}</b>
            <span>{String(replayFrame?.signals?.[activeSignal?.signal_type]?.value ?? activeSignal?.current_state ?? "—")}</span>
          </div>

          <nav aria-label="Capteurs opérationnels">
            {signals.map((signal) => {
              const replayed = replayFrame?.signals[signal.signal_type];
              const severity = replayed?.severity || signal.local_severity || "NORMAL";
              return <button
                type="button"
                key={signal.signal_type}
                className={activeSignal?.signal_type === signal.signal_type ? "active" : ""}
                onClick={() => setSelectedSignal(signal.signal_type)}
              >
                <i className={tone(severity)}/>
                <span>
                  <b>{SIGNAL_LABELS[signal.signal_type] || signal.signal_type}</b>
                  <small>{replayed ? String(replayed.value) : String(signal.current_state ?? "—")}</small>
                </span>
                <Badge tone={tone(severity)}>{severity}</Badge>
              </button>;
            })}
          </nav>

          {annotationSlot ? <div className="fleet-twin-annotation-slot">{annotationSlot}</div> : null}
        </div>

        <button
          type="button"
          className="fleet-twin-signals-resizer"
          aria-label="Redimensionner le panneau des signaux"
          title="Glisser pour redimensionner · Double-clic pour réinitialiser"
          onPointerDown={beginSignalsResize}
          onKeyDown={resizeSignalsWithKeyboard}
          onDoubleClick={() => setSignalsWidth(286)}
        ><GripVertical size={16}/></button>
      </>}
    </aside>

    <section className="fleet-twin-unity-scene">
      <UnityOperationalTwinScene
        selectedSensor={activeSignal?.signal_type}
        health={String(displayedSeverity || "NORMAL").toLowerCase()}
        connectivity="online"
        sensorStates={sensorStates}
        onSelect={setSelectedSignal}
        onAddAnnotation={onAddAnnotation}
        messageCount={readOnly ? 0 : conversationSummary.messageCount}
        onOpenMessages={readOnly ? undefined : () => setConversationDockOpen(true)}
      />
      {!readOnly && conversationDockOpen && <TwinConversationDock
        hiveName={twin.hive_name}
        conversations={conversationSummary.conversations}
        onClose={() => setConversationDockOpen(false)}
      />}
      {replayOpen && <div className="fleet-twin-replay"><ReplayConsole
        frames={replayFrames}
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
        }}
        compact
      /></div>}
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

    {readOnly ? <aside className="fleet-twin-readonly-panel" aria-label="Consultation de la projection">
      <header>
        <span className="section-kicker">CONSULTATION</span>
        <h3>Etat opérationnel</h3>
      </header>
      <div className="fleet-twin-readonly-current">
        <small>Signal sélectionné</small>
        <b>{SIGNAL_LABELS[activeSignal?.signal_type] || activeSignal?.signal_type || "Aucun signal"}</b>
        <span>{String(activeSignal?.current_state ?? "—")} · {activeSignal?.acquisition_status || "UNKNOWN"}</span>
      </div>
      <div className="fleet-twin-readonly-list">
        {signals.map((signal) => <button type="button" key={signal.signal_type} onClick={() => setSelectedSignal(signal.signal_type)}>
          <span>{SIGNAL_LABELS[signal.signal_type] || signal.signal_type}</span>
          <Badge tone={tone(signal.local_severity || "NORMAL")}>{signal.local_severity || "NORMAL"}</Badge>
        </button>)}
      </div>
      <p>Cette vue présente uniquement les observations ayant passé les contrôles d'admissibilité.</p>
    </aside> : <TwinIncidentPanel
      twin={twin}
      signal={activeSignal}
      signals={signals}
      onSelectSignal={setSelectedSignal}
      onOpenCoordination={onOpenCoordination}
      onStartLocalVerification={setVerificationContext}
      onMessageSummaryChange={setConversationSummary}
    />}

    {!readOnly && verificationContext && <VerificationRequestModal
      context={verificationContext}
      onClose={() => setVerificationContext(null)}
      onCreated={(verification) => {
        verificationContext.onCreated?.(verification);
        setVerificationContext(null);
      }}
    />}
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

export function OperationalAccountPage({ user, onLogout, go }) {
  const displayName = user?.full_name || user?.name || user?.email?.split("@")[0] || "Superviseur";
  const email = user?.email || "superviseur@ibee.local";
  const [copied, setCopied] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [compactMode, setCompactMode] = useState(() => localStorage.getItem("ibee.preference.compact") === "true");
  const [reducedMotion, setReducedMotion] = useState(() => localStorage.getItem("ibee.preference.reduced-motion") === "true");

  useEffect(() => {
    localStorage.setItem("ibee.preference.compact", String(compactMode));
    document.documentElement.dataset.ibeeCompact = compactMode ? "true" : "false";
  }, [compactMode]);

  useEffect(() => {
    localStorage.setItem("ibee.preference.reduced-motion", String(reducedMotion));
    document.documentElement.dataset.ibeeReducedMotion = reducedMotion ? "true" : "false";
  }, [reducedMotion]);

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
      actions={<button type="button" className="btn secondary account-header-action" onClick={() => go?.("twins")}><Cube/> Ouvrir la supervision</button>}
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
        <div className="notification-toolbar"><div>{[["ALL", "Toutes"], ["INCIDENT", "Incidents"], ["EVENEMENT", "Événements"], ["DECISION", "Décisions"]].map(([value, label]) => <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div><button type="button" className="mark-read" onClick={() => setReadIds(new Set(notifications.map((item) => item.id)))} disabled={!unreadCount}>Marquer comme lues</button></div>
        <div className="notification-feed">{visible.map((item) => <button type="button" key={item.id} className={`operational-notification ${readIds.has(item.id) ? "" : "unread"}`} onClick={() => openNotification(item)}><span className={`operational-notification-icon ${tone(item.severity)}`}><Bell size={16}/></span><span className="operational-notification-copy"><strong>{item.title}</strong><span>{item.description}</span></span><time>{date(item.timestamp)}</time><CaretRight/></button>)}{!visible.length && <EmptyOperationalState title="Aucune notification" text="Aucune alerte ne correspond au filtre sélectionné."/>}</div>
      </section>
      <aside className="panel notification-summary"><div><span className="section-kicker">SITUATION COURANTE</span><h2>Boîte de supervision</h2><p>Les entrées proviennent des incidents ouverts, des événements opérationnels et des décisions évaluées.</p></div><dl><div><dt>À lire</dt><dd>{unreadCount}</dd></div><div><dt>Critiques</dt><dd>{criticalCount}</dd></div><div><dt>Incidents</dt><dd>{(data.incidents || []).length}</dd></div><div><dt>Décisions</dt><dd>{(data.decisions || []).length}</dd></div></dl><button type="button" className="btn secondary full" onClick={() => go?.("incidents")}><WarningCircle/> Ouvrir les incidents</button></aside>
    </div>
  </>;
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

export function OperationalTwinsPage({ data, openTwin, go }) {
  const [beekeeper, setBeekeeper] = useState("all");
  const [fleetSeverity, setFleetSeverity] = useState("ALL");
  const [fleetQuery, setFleetQuery] = useState("");
  const [isFleetFullscreen, setIsFleetFullscreen] = useState(false);
  const [focusedHiveId, setFocusedHiveId] = useState(null);
  const [isTwinSceneLoading, setIsTwinSceneLoading] = useState(false);
  const [focusedTwinActions, setFocusedTwinActions] = useState(null);
  const beekeeperOf = (twin) => twin.beekeeper_name || twin.apiculteur_name || twin.owner_name || "Mohamed Moutaoikil";
  const twins = uniqueOperationalTwins(data.twins);
  const matchesFleet = (twin) => {
    const query = fleetQuery.trim().toLocaleLowerCase("fr");
    const matchesBeekeeper = beekeeper === "all" || beekeeperOf(twin) === beekeeper;
    const matchesSeverity = fleetSeverity === "ALL" || String(twin.global_severity || "").toUpperCase() === fleetSeverity;
    return matchesBeekeeper && matchesSeverity && (!query || searchable(twin.hive_name, beekeeperOf(twin), twin.global_severity).includes(query));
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

  return <><PageHeader eyebrow="SUPERVISION OPÉRATIONNELLE" title="Operational Twins" subtitle="Etat courant construit uniquement a partir des observations fiables." actions={<button type="button" className="btn secondary" onClick={() => setIsFleetFullscreen(true)} disabled={!data.twins.length}><ArrowsOut/> Zoomer la flotte</button>}/>
    {twins.length ? <>{!isFleetFullscreen && <><OperationalTwinFleetWorkspace twins={twins} beekeeper={beekeeper} severity={fleetSeverity} query={fleetQuery} beekeeperOf={beekeeperOf} onBeekeeperChange={setBeekeeper} onSeverityChange={setFleetSeverity} onQueryChange={setFleetQuery} onSelectHive={openFleetTwin} onExpand={() => setIsFleetFullscreen(true)}/><ProjectedTwinsExplorer
      twins={filteredTwins}
      totalCount={twins.length}
      beekeeper={beekeeper}
      severity={fleetSeverity}
      query={fleetQuery}
      beekeeperOf={beekeeperOf}
      onQueryChange={setFleetQuery}
      onSeverityChange={setFleetSeverity}
      onClearBeekeeper={() => setBeekeeper("all")}
      onSelectHive={openFleetTwin}
    /></>}</> : <EmptyOperationalState title="Aucun Operational Twin" text="La projection cree un Twin apres la premiere decision fiable."/>}
    {isFleetFullscreen && <section
      className={`fleet-fullscreen ${focusedTwin ? "drilldown" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Vue 3D agrandie de la flotte"
    >
      <header>
        <div>
          <span className="section-kicker">{focusedTwin ? "OPERATIONAL TWIN" : "FLOTTE OPÉRATIONNELLE"}</span>
          <h2>{focusedTwin ? focusedTwin.hive_name : beekeeper === "all" ? "Toutes les ruches" : beekeeper}</h2>
          <p>{focusedTwin ? "" : ""}</p>
        </div>
        <div className="fleet-fullscreen-actions">
          {focusedTwin && <>
            <button type="button" className="fleet-header-action back" onClick={() => { setFocusedTwinActions(null); setFocusedHiveId(null); }}>
              <ArrowLeft/><span>Retour au rucher</span>
            </button>
            <button
              type="button"
              className={`fleet-header-action replay ${focusedTwinActions?.replayOpen ? "active" : ""}`}
              disabled={!focusedTwinActions?.canReplay}
              onClick={() => focusedTwinActions?.toggleReplay?.()}
            >
              <Clock/><span>{focusedTwinActions?.replayOpen ? "Quitter le Replay" : "Replay"}</span>
            </button>
            <button
              type="button"
              className="fleet-header-action report"
              onClick={() => focusedTwinActions?.generateReport?.()}
              disabled={!focusedTwinActions}
            >
              <FileText/><span>Rapport de la ruche</span>
            </button>
            <button
              type="button"
              className="fleet-header-action simulation"
              onClick={() => {
                closeFleetFullscreen();
                go?.("simulation");
              }}
            >
              <SlidersHorizontal/><span>Simuler une panne</span>
            </button>
          </>}
          <button type="button" className="fleet-header-action reduce" onClick={closeFleetFullscreen}>
            <ArrowsIn/><span>Réduire</span>
          </button>
        </div>
      </header>
      {focusedTwin ? <>
        <FleetTwinDrilldown
          key={focusedTwin.hive_id}
          twin={focusedTwin}
          onOpenCoordination={() => go?.("coordination")}
          onActionsReady={setFocusedTwinActions}
        />
        {isTwinSceneLoading && <div className="fleet-drilldown-loading" role="status"><Cube size={30}/><strong>Chargement de la scène Unity</strong><span>Préparation du Twin {focusedTwin.hive_name}</span></div>}
      </> : <OperationalTwinFleetWorkspace
        twins={twins}
        beekeeper={beekeeper}
        severity={fleetSeverity}
        query={fleetQuery}
        beekeeperOf={beekeeperOf}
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
  const twin = data.twins.find((item) => item.hive_id === selectedHiveId) || data.twins[0];
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const [annotations, setAnnotations] = useState([]);
  const [annotationError, setAnnotationError] = useState("");
  const [twinActions, setTwinActions] = useState(null);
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

  const author = user?.full_name || user?.name || user?.email || "Technicien I-BEE";
  const attentionCount = (twin.signals || []).filter((signal) => ["WARNING", "CRITICAL", "DEGRADED"].includes(String(signal.local_severity || "").toUpperCase())).length;

  return <>
    <PageHeader
      eyebrow="OPERATIONAL TWIN"
      title={twin.hive_name}
      subtitle="Vue opérationnelle unifiée d’une ruche avec scène 3D, coordination contextuelle et annotations partagées."
      actions={<div className="single-twin-actions">
        <button type="button" className="fleet-header-action back" onClick={() => go("twins")}>
          <ArrowLeft/><span>Retour au rucher</span>
        </button>
        <button
          type="button"
          className={`fleet-header-action replay ${twinActions?.replayOpen ? "active" : ""}`}
          disabled={!twinActions?.canReplay}
          onClick={() => twinActions?.toggleReplay?.()}
        >
          <Clock/><span>{twinActions?.replayOpen ? "Quitter le replay" : "Replay"}</span>
        </button>
        <button
          type="button"
          className="fleet-header-action report"
          disabled={!twinActions}
          onClick={() => twinActions?.generateReport?.()}
        >
          <FileText/><span>Rapport de la ruche</span>
        </button>
        <button
          type="button"
          className="fleet-header-action annotation"
          onClick={() => setAnnotationOpen(true)}
        >
          <NotePencil/><span>Ajouter une annotation</span>
        </button>
        <button type="button" className="fleet-header-action simulation" onClick={() => go("simulation")}>
          <SlidersHorizontal/><span>Simuler une panne</span>
        </button>
      </div>}
    />

    <div className="twin-state-grid operational single-hive-overview">
      <span><small>SÉVERITÉ GLOBALE</small><Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge></span>
      <span><small>DERNIÈRE OBSERVATION</small><b>{date(twin.last_observed_at)}</b></span>
      <span><small>RÉVISION</small><b>{twin.revision}</b></span>
      <span><small>POLITIQUE ACTIVE</small><b>{twin.policy_version || "—"}</b></span>
      <button type="button" onClick={() => go("coordination")}>
        <small>SIGNAUX À SUIVRE</small>
        <b>{attentionCount}</b>
        <small>{attentionCount ? "Ouvrir la coordination contextuelle" : "Aucun signal critique à traiter"}</small>
      </button>
    </div>

    <FleetTwinDrilldown
      key={twin.hive_id}
      twin={twin}
      onOpenCoordination={() => go("coordination")}
      onActionsReady={setTwinActions}
      annotationSlot={<HiveAnnotations annotations={annotations} error={annotationError} onAdd={() => setAnnotationOpen(true)} compact/>}
      onAddAnnotation={() => setAnnotationOpen(true)}
    />
    <BiologicalObservationPanel hiveId={twin.hive_id} />

    {annotationOpen && <AnnotationDialog hiveName={twin.hive_name} author={author} onClose={() => setAnnotationOpen(false)} onSave={saveAnnotation}/>}
  </>;
}

export function OperationalSimulationPage({ go, data }) {
  return <><PageHeader eyebrow="LABORATOIRE BIOLOGIQUE" title="Simulation isolée" subtitle="Évaluez un payload biologique réel, sans modifier le Twin opérationnel ni les incidents." actions={<button className="btn secondary" onClick={() => go("twins")}>Retour aux Twins</button>}/>
    <SimulationLauncherCard twins={data?.twins || []} />
  </>;
}
