import { useEffect, useState } from "react";
import { SimulationLauncherCard } from "../../features/simulation";
import UnityOperationalTwinScene from "../../features/unity/UnityOperationalTwinScene";
import OperationalTwinFleetWorkspace from "../../features/operationalTwin/OperationalTwinFleetWorkspace";
import "../../features/operationalTwin/operationalTwinDrilldown.css";
import "../../features/operationalTwin/operationalTwinImmersive.css";
import useAuthStore from "../../store/useAuthStore";
import { createOperationalTwinAnnotation, getOperationalTwinAnnotations } from "../../api/operationalTechnician";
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
  ListChecks, NotePencil, Pause, Play, Pulse, ShieldCheck, SlidersHorizontal, WarningCircle, X,
} from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";

const SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Couvercle",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Source de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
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

function FleetTwinDrilldown({ twin, onOpenCoordination }) {
  const [selectedSignal, setSelectedSignal] = useState(twin.signals[0]?.signal_type || null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayPeriod, setReplayPeriod] = useState("ALL");
  const [conversationSummary, setConversationSummary] = useState({ conversations: [], messageCount: 0 });
  const [conversationDockOpen, setConversationDockOpen] = useState(false);
  const [verificationContext, setVerificationContext] = useState(null);
  const replayFrames = buildReplayFrames(twin, filterReplayEvents(twin.events, replayPeriod));
  const activeSignal = twin.signals.find((signal) => signal.signal_type === selectedSignal) || twin.signals[0];
  const replayFrame = replayOpen ? replayFrames[replayIndex] : null;
  const sensorStates = replayFrame
    ? replaySensorStates(replayFrame)
    : Object.fromEntries(twin.signals.map((signal) => [signal.signal_type, {
      state: signal.acquisition_status !== "OK" ? "unavailable" : String(signal.local_severity || "NORMAL").toLowerCase(),
    }]));
  const displayedSeverity = replayFrame?.severity || twin.global_severity;

  useEffect(() => {
    if (!replayOpen || !replayPlaying || replayFrames.length < 2) return undefined;
    const timer = window.setInterval(() => setReplayIndex((current) => (current + 1) % replayFrames.length), 1400 / replaySpeed);
    return () => window.clearInterval(timer);
  }, [replayOpen, replayPlaying, replayFrames.length, replaySpeed]);

  return <section className="fleet-twin-drilldown" aria-label={`Twin détaillé de ${twin.hive_name}`}>
    <aside className="fleet-twin-signals">
      <header><span className="section-kicker">OPERATIONAL TWIN</span><h2>{twin.hive_name}</h2><p>État opérationnel fiable et signaux projetés.</p></header>
      <div className="fleet-twin-status"><Badge tone={tone(displayedSeverity)}>{displayedSeverity}</Badge><span><small>Révision</small><b>{twin.revision}</b></span><span><small>Politique</small><b>{twin.policy_version}</b></span></div>
      <nav aria-label="Capteurs opérationnels">{twin.signals.map((signal) => {
        const replayed = replayFrame?.signals[signal.signal_type];
        const severity = replayed?.severity || signal.local_severity;
        return <button type="button" key={signal.signal_type} className={activeSignal?.signal_type === signal.signal_type ? "active" : ""} onClick={() => setSelectedSignal(signal.signal_type)}><span><b>{SIGNAL_LABELS[signal.signal_type]}</b><small>{replayed ? String(replayed.value) : signal.current_state}</small></span><Badge tone={tone(severity)}>{severity}</Badge></button>;
      })}</nav>
    </aside>
    <section className="fleet-twin-unity-scene">
      <UnityOperationalTwinScene selectedSensor={activeSignal?.signal_type} health={String(displayedSeverity || "NORMAL").toLowerCase()} connectivity="online" sensorStates={sensorStates} onSelect={setSelectedSignal} messageCount={conversationSummary.messageCount} onOpenMessages={() => setConversationDockOpen(true)} />
      {conversationDockOpen && <TwinConversationDock hiveName={twin.hive_name} conversations={conversationSummary.conversations} onClose={() => setConversationDockOpen(false)} />}
      <div className="fleet-twin-scene-actions"><button type="button" className={`btn secondary ${replayOpen ? "active" : ""}`} disabled={!replayFrames.length} onClick={() => { setReplayIndex(0); setReplayPlaying(false); setReplayOpen((current) => !current); }}><Clock/> {replayOpen ? "Quitter le Replay" : "Replay"}</button></div>
      {replayOpen && <div className="fleet-twin-replay"><ReplayConsole frames={replayFrames} index={replayIndex} playing={replayPlaying} speed={replaySpeed} onIndex={setReplayIndex} onPlaying={setReplayPlaying} onSpeed={setReplaySpeed} period={replayPeriod} onPeriodChange={(period) => { setReplayPeriod(period); setReplayIndex(0); setReplayPlaying(false); }} onClose={() => { setReplayOpen(false); setReplayPlaying(false); }} compact /></div>}
      {!replayOpen && <p className="fleet-twin-hint">Glisser pour tourner · Cliquer un composant pour afficher son signal</p>}
    </section>
    <TwinIncidentPanel twin={twin} signal={activeSignal} signals={twin.signals} onSelectSignal={setSelectedSignal} onOpenCoordination={onOpenCoordination} onStartLocalVerification={setVerificationContext} onMessageSummaryChange={setConversationSummary} />
    {verificationContext && <VerificationRequestModal context={verificationContext} onClose={() => setVerificationContext(null)} onCreated={(verification) => { verificationContext.onCreated?.(verification); setVerificationContext(null); }} />}
  </section>;
}

export function OperationalPipelinePage({ data, go, openEvent }) {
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
  </>;
}

export function OperationalEventPage({ data, selectedEventId, go }) {
  const event = data.events.find((item) => item.source_event_id === selectedEventId) || data.events[0];
  const decision = data.decisions.find((item) => item.source_event_id === event?.source_event_id);
  const hasOperationalDeviation = ["DEGRADED", "WARNING", "CRITICAL"].includes(String(event?.severity || "").toUpperCase());
  const problemStage = hasOperationalDeviation ? 5 : -1;
  const [stageSelection, setStageSelection] = useState({ eventId: null, index: 0 });
  const selectedStage = stageSelection.eventId === event?.source_event_id ? stageSelection.index : problemStage >= 0 ? problemStage : 0;
  if (!event) return <><PageHeader eyebrow="TRACE OPERATIONNELLE" title="Detail d'un evenement" subtitle="Lecture de la preuve de traitement."/><EmptyOperationalState title="Aucun evenement disponible" text="Le detail apparaitra apres la premiere projection operationnelle."/></>;
  const contract = data.contracts[0];
  const stages = [
    { title: "Réception", component: "Transport entrant", icon: Broadcast, summary: "Événement remis à l’orchestrateur", facts: [["Identité source", event.source_event_id], ["Projection observée", date(event.projected_at)]] },
    { title: "Contrat", component: "SourceContractValidator", icon: ShieldCheck, summary: "Structure opérationnelle reconnue", facts: [["Contrat", contract?.id || "ibee-operational-sensor-payload-v1"], ["Version", contract?.version || "1.0.0"]] },
    { title: "Adaptation", component: "OperationalAdapter", icon: SlidersHorizontal, summary: "Format externe transformé en commande canonique", facts: [["Sortie", "OperationalObservationCommand"], ["Signal transporté", event.signal_type || "État global"]] },
    { title: "Contexte", component: "Identité et temporalité", icon: Clock, summary: "Ruche, équipement et ordre de l’observation résolus", facts: [["Ruche", event.hive_name || "Non résolue"], ["Observé à", date(event.observed_at)]] },
    { title: "Admissibilité", component: "SignalAdmissibilityService", icon: ListChecks, summary: "Le signal est exploitable par les politiques", facts: [["Signal", SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"], ["Valeur reçue", event.new_value ?? "—"]] },
    { title: "Décision", component: "OperationalDecisionEngine", icon: decisionAsset, isImage: true, summary: hasOperationalDeviation ? "Écart opérationnel détecté ici" : "Aucune anomalie opérationnelle", facts: [["Sévérité", event.severity], ["Raison", event.reason_codes?.join(" · ") || "Aucune raison bloquante"]] },
    { title: "Projection", component: "OperationalTwinProjectionService", icon: Cube, summary: "Nouvel état fiable persisté dans le Twin", facts: [["Événement Twin", event.event_type.replaceAll("_", " ")], ["Projeté à", date(event.projected_at)]] },
  ];
  const activeStage = stages[selectedStage];
  return <><PageHeader eyebrow="TRACE OPERATIONNELLE" title={`Evenement ${event.source_event_id}`} subtitle={`${event.hive_name || "Ruche"} · parcours complet d'une observation fiable`} actions={<><Badge tone={tone(event.severity)}>{event.severity}</Badge><button className="btn secondary" onClick={() => go("pipeline")}><ArrowLeft/> Retour au pipeline</button></>}/>
    <section className={`event-location-banner ${hasOperationalDeviation ? tone(event.severity) : "ok"}`}><span><Pulse/></span><div><small>LOCALISATION DU DIAGNOSTIC</small><strong>{hasOperationalDeviation ? "Écart opérationnel localisé dans la décision" : "Aucune rupture détectée dans le parcours"}</strong><p>{hasOperationalDeviation ? "Le transport, le contrat et les contrôles sont valides. La politique métier a produit un état à surveiller." : "Toutes les étapes ont abouti et l’état fiable a été projeté dans l’Operational Twin."}</p></div><Badge tone={hasOperationalDeviation ? tone(event.severity) : "ok"}>{hasOperationalDeviation ? stages[problemStage].title : "PARCOURS COMPLET"}</Badge></section>
    <section className="panel interactive-event-trace">
      <div className="panel-head"><div><span className="section-kicker">PARCOURS INTERACTIF</span><span className="muted-count">Sélectionnez une étape pour lire sa preuve</span></div><span className="trace-completion"><i/>7 / 7 étapes exécutées</span></div>
      <div className="interactive-event-track">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const state = index === problemStage ? tone(event.severity) : "ok";
          return <div className="interactive-event-step-wrap" key={stage.title}>
            <button type="button" className={`interactive-event-step ${state} ${selectedStage === index ? "selected" : ""}`} onClick={() => setStageSelection({ eventId: event.source_event_id, index })} aria-pressed={selectedStage === index}>
              <span className="event-step-number">{index + 1}</span>
              <span className="event-step-icon">{stage.isImage ? <img src={Icon} alt="" aria-hidden="true"/> : <Icon/>}</span>
              <b>{stage.title}</b><small>{stage.component}</small>
              <em>{index === problemStage ? "ÉCART ICI" : "PASS"}</em>
            </button>
            {index < stages.length - 1 && <span className={`event-step-link ${index + 1 === problemStage ? tone(event.severity) : "ok"}`} aria-hidden="true"><i/></span>}
          </div>;
        })}
      </div>
    </section>
    <div className="event-proof-layout">
      <section className={`panel selected-stage-proof ${selectedStage === problemStage ? tone(event.severity) : "ok"}`}>
        <div className="selected-stage-title"><span>{selectedStage + 1}</span><div><small>ÉTAPE SÉLECTIONNÉE</small><h2>{activeStage.title}</h2><p>{activeStage.component}</p></div><Badge tone={selectedStage === problemStage ? tone(event.severity) : "ok"}>{selectedStage === problemStage ? "ÉCART" : "VALIDÉE"}</Badge></div>
        <p className="stage-proof-summary">{activeStage.summary}</p>
        <dl>{activeStage.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value ?? "—")}</dd></div>)}</dl>
      </section>
      <aside className="panel event-decision-proof"><div className="panel-head"><span className="section-kicker">IMPACT OPÉRATIONNEL</span><Badge tone={tone(event.severity)}>{event.severity}</Badge></div><div className="event-value-transition"><span><small>Avant</small><b>{event.previous_value ?? "—"}</b></span><CaretRight/><span><small>Après</small><b>{event.new_value ?? "—"}</b></span></div><div className="event-signal-proof"><small>Signal concerné</small><b>{SIGNAL_LABELS[event.signal_type] || event.signal_type || "État global"}</b><p>{event.reason_codes?.length ? event.reason_codes.join(" · ") : "Aucune raison bloquante enregistrée."}</p></div><button type="button" className="btn secondary full" onClick={() => setStageSelection({ eventId: event.source_event_id, index: 5 })}>Voir la décision</button></aside>
    </div>
    <section className="panel event-local-decisions"><div className="panel-head"><span className="section-kicker">DECISIONS LOCALES</span><span className="muted-count">{Object.keys(decision?.local_decisions || {}).length} domaines évalués</span></div><div>{Object.entries(decision?.local_decisions || {}).map(([domain, item]) => <article className={tone(item.severity)} key={domain}><span><small>{domain}</small><b>{item.state}</b></span><Badge tone={tone(item.severity)}>{item.severity}</Badge></article>)}</div></section>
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
  const groups = Object.values((data.twins || []).reduce((result, twin) => {
    const name = twin.beekeeper_name || twin.apiculteur_name || "Apiculteur non renseigne";
    if (!result[name]) result[name] = { name, twins: [], critical: 0, warning: 0 };
    result[name].twins.push(twin);
    if (twin.global_severity === "CRITICAL") result[name].critical += 1;
    if (twin.global_severity === "WARNING") result[name].warning += 1;
    return result;
  }, {})).filter((group) => group.name.toLowerCase().includes(query.toLowerCase()));

  return <>
    <PageHeader eyebrow="SUPERVISION METIER" title="Apiculteurs suivis" subtitle="Vue de consultation des ruches operationnelles par apiculteur." />
    <section className="panel operational-beekeeper-toolbar"><div><strong>{groups.length}</strong><span>apiculteur(s) dans le perimetre courant</span></div><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un apiculteur" /></section>
    <section className="operational-beekeeper-grid">{groups.map((group) => <article className="panel operational-beekeeper-card" key={group.name}><header><span className="source-logo s1"><House size={20}/></span><div><small>APICULTEUR</small><h2>{group.name}</h2></div><Badge tone={group.critical ? "bad" : group.warning ? "warn" : "ok"}>{group.critical ? "Attention requise" : group.warning ? "A suivre" : "Operationnel"}</Badge></header><dl><div><dt>Ruches projetees</dt><dd>{group.twins.length}</dd></div><div><dt>Critiques</dt><dd>{group.critical}</dd></div><div><dt>Avertissements</dt><dd>{group.warning}</dd></div></dl><div className="operational-beekeeper-hives">{group.twins.map((twin) => <button type="button" key={twin.id} onClick={() => openTwin(twin.hive_id)}><span className={`status-dot ${tone(twin.global_severity)}`}/><span>{twin.hive_name}</span><Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge><CaretRight/></button>)}</div></article>)}</section>
    {!groups.length && <EmptyOperationalState title="Aucun apiculteur trouve" text="Aucun Operational Twin ne correspond a cette recherche." />}
  </>;
}

export function OperationalAccountPage({ user, onLogout }) {
  const displayName = user?.email?.split("@")[0] || "Superviseur";
  return <>
    <PageHeader eyebrow="ESPACE SUPERVISEUR" title="Compte et parametres" subtitle="Informations de session et acces aux outils de supervision." />
    <div className="operational-account-grid"><section className="panel operational-account-profile"><span className="avatar">{displayName[0]?.toUpperCase() || "S"}</span><div><small>COMPTE CONNECTE</small><h2>{displayName}</h2><p>{user?.email || "superviseur@ibee.local"}</p><Badge tone="purple">SUPERVISEUR</Badge></div></section><section className="panel operational-account-access"><span className="section-kicker">PERIMETRE D'ACCES</span><ul><li><ShieldCheck size={17}/><span>Supervision des sources, contrats et incidents</span></li><li><ListChecks size={17}/><span>Consultation des politiques et decisions DMN</span></li><li><Cube size={17}/><span>Lecture des Operational Twins et simulations</span></li></ul></section></div>
    <section className="panel operational-account-actions"><div><span className="section-kicker">SESSION</span><h2>Deconnexion</h2><p>Ferme la session operationnelle sur cet appareil.</p></div><button type="button" className="btn secondary" onClick={onLogout}><ArrowLeft/> Se deconnecter</button></section>
    <section className="panel operational-account-note"><Gear size={19}/><div><strong>Parametres d'administration</strong><p>La creation de comptes, les roles et les associations de cooperative restent volontairement reserves au super administrateur.</p></div></section>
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
  const [sort, setSort] = useState("recent");
  const [selectedId, setSelectedId] = useState(null);
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const visible = incidents
    .filter((incident) => severity === "ALL" || incident.severity === severity)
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

  return <><PageHeader eyebrow="SUPERVISION TECHNIQUE" title="Incidents techniques" subtitle="Changements opérationnels qui exigent une attention du technicien."/>
    <div className="metric-row operational-metrics attention-metrics">
      <Metric icon={WarningCircle} label="Incidents ouverts" value={data.summary?.incidents_open ?? incidents.length} sub="À examiner" tone="orange"/>
      <Metric icon={ShieldCheck} label="Critiques" value={criticalCount} sub="Priorité immédiate" tone="orange"/>
      <Metric icon={Clock} label="Avertissements" value={warningCount} sub="Surveillance requise" tone="blue"/>
      <Metric icon={House} label="Ruches affectées" value={affectedHives} sub="Périmètre courant" tone="purple"/>
    </div>
    <section className="attention-workspace">
      <div className="panel attention-list-panel">
        <div className="attention-toolbar">
          <label className="attention-search"><span>Rechercher</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, signal, motif ou événement…"/></label>
          <div className="attention-segments" aria-label="Filtrer par gravité">
            {["ALL", "CRITICAL", "WARNING"].map((item) => <button type="button" className={severity === item ? "active" : ""} key={item} onClick={() => setSeverity(item)}>{item === "ALL" ? "Tous" : item}</button>)}
          </div>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les incidents"><option value="recent">Plus récents</option><option value="oldest">Plus anciens</option><option value="severity">Gravité</option></select></label>
          {(query || severity !== "ALL") && <button type="button" className="attention-reset" onClick={() => { setQuery(""); setSeverity("ALL"); }}><X/> Réinitialiser</button>}
        </div>
        <div className="attention-table-head"><span>Gravité</span><span>Incident</span><span>Ruche et signal</span><span>Diagnostic</span><span>Heure</span><span/></div>
        <div className="attention-rows">
          {visible.map((incident) => <button type="button" className={`attention-row ${selected?.id === incident.id ? "selected" : ""}`} key={incident.id} onClick={() => setSelectedId(incident.id)}>
            <Badge tone={tone(incident.severity)}>{incident.severity}</Badge>
            <span><b>{incident.event_type?.replaceAll("_", " ") || "INCIDENT OPÉRATIONNEL"}</b><small>{incident.source_event_id || `Incident #${incident.id}`}</small></span>
            <span><b>{incident.hive_name || "Ruche non résolue"}</b><small>{SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État global"}</small></span>
            <span className="attention-reasons">{incident.reason_codes?.join(" · ") || "Diagnostic disponible"}</span>
            <time>{date(incident.observed_at || incident.projected_at)}</time>
            <CaretRight/>
          </button>)}
          {!visible.length && <EmptyOperationalState title="Aucun incident correspondant" text="Modifiez la recherche ou les filtres de gravité."/>}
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

  return <><PageHeader eyebrow="PILIER 2 - DECISION OPERATIONNELLE" title="Centre de décisions" subtitle="Décisions traçables calculées à partir des cinq signaux admissibles."/>
    <div className="metric-row operational-metrics decision-metrics">
      <Metric icon={ListChecks} label="Décisions évaluées" value={data.summary?.decisions_total ?? decisions.length} sub="Preuves persistantes" tone="blue"/>
      <Metric icon={ShieldCheck} label="Normales" value={data.summary?.normal ?? count("NORMAL")} sub="Aucune anomalie" tone="green"/>
      <Metric icon={Clock} label="À surveiller" value={count("DEGRADED") + count("WARNING")} sub="Dégradées et Warning" tone="orange"/>
      <Metric icon={WarningCircle} label="Critiques" value={data.summary?.critical ?? count("CRITICAL")} sub="Décisions prioritaires" tone="orange"/>
    </div>
    <section className="attention-workspace decision-workspace">
      <div className="panel attention-list-panel">
        <div className="attention-toolbar decision-toolbar">
          <label className="attention-search"><span>Rechercher</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, raison, politique ou état…"/></label>
          <div className="attention-segments" aria-label="Filtrer par décision">
            {["ALL", "NORMAL", "DEGRADED", "WARNING", "CRITICAL"].map((item) => <button type="button" className={severity === item ? "active" : ""} key={item} onClick={() => setSeverity(item)}>{item === "ALL" ? "Toutes" : item}</button>)}
          </div>
          <label className="attention-sort policy-select"><Cube/><select value={policy} onChange={(event) => setPolicy(event.target.value)} aria-label="Filtrer par politique"><option value="ALL">Toutes les politiques</option>{policies.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les décisions"><option value="recent">Plus récentes</option><option value="oldest">Plus anciennes</option><option value="severity">Gravité</option></select></label>
        </div>
        <div className="attention-table-head decision-table-head"><span>Décision</span><span>Ruche</span><span>Raison principale</span><span>Politique</span><span>Évaluation</span><span/></div>
        <div className="attention-rows">
          {visible.map((decision) => <button type="button" className={`attention-row decision-row ${selected?.id === decision.id ? "selected" : ""}`} key={decision.id} onClick={() => setSelectedId(decision.id)}>
            <Badge tone={tone(decision.global_severity)}>{decision.global_severity}</Badge>
            <span><b>{decision.hive_name || "Ruche non résolue"}</b><small>{decision.source_event_id || `Décision #${decision.id}`}</small></span>
            <span className="attention-reasons">{decision.primary_reasons?.join(" · ") || "Aucune anomalie détectée"}</span>
            <code>{decision.policy_version || "—"}</code>
            <time>{date(decision.evaluated_at)}</time>
            <CaretRight/>
          </button>)}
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
  if (!incident) return <aside className="panel attention-inspector empty"><WarningCircle/><b>Aucun incident sélectionné</b><p>Sélectionnez une ligne pour consulter son diagnostic.</p></aside>;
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
  return <aside className="panel attention-inspector">
    <header><span className={`attention-inspector-icon ${tone(incident.severity)}`}><WarningCircle/></span><div><small>INCIDENT SÉLECTIONNÉ</small><h2>{incident.event_type?.replaceAll("_", " ") || "Incident opérationnel"}</h2></div><Badge tone={tone(incident.severity)}>{incident.severity}</Badge></header>
    <section className="attention-transition"><span><small>État précédent</small><b>{String(incident.previous_value ?? "—")}</b></span><CaretRight/><span><small>Nouvel état</small><b>{String(incident.new_value ?? "—")}</b></span></section>
    <dl className="attention-details">
      <div><dt>Ruche</dt><dd>{incident.hive_name || "Non résolue"}</dd></div>
      <div><dt>Signal</dt><dd>{SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "État global"}</dd></div>
      <div><dt>Observé à</dt><dd>{date(incident.observed_at)}</dd></div>
      <div><dt>Projeté à</dt><dd>{date(incident.projected_at)}</dd></div>
    </dl>
    <section className="attention-diagnostic"><small>DIAGNOSTIC ENREGISTRÉ</small>{incident.reason_codes?.length ? incident.reason_codes.map((reason) => <span key={reason}><i/>{reason}</span>) : <p>Aucun code de diagnostic détaillé.</p>}</section>
    <section className="attention-reference"><small>ID DE CORRÉLATION</small><code>{incident.source_event_id || "—"}</code></section>
    <button type="button" className="btn primary full" onClick={beginQualification} disabled={creating}>{creating ? "Création du dossier…" : "Qualifier cette anomalie"}<CaretRight/></button>
    {qualificationError && <p className="attention-error">{qualificationError}</p>}
    <button type="button" className="btn secondary full" onClick={() => openEvent(incident.source_event_id)} disabled={!incident.source_event_id}>Ouvrir la traçabilité <CaretRight/></button>
  </aside>;
}

function DecisionInspector({ decision, openEvent }) {
  if (!decision) return <aside className="panel attention-inspector empty"><ListChecks/><b>Aucune décision sélectionnée</b><p>Sélectionnez une ligne pour afficher les preuves de décision.</p></aside>;
  const localDecisions = Object.entries(decision.local_decisions || {});
  return <aside className="panel attention-inspector decision-inspector">
    <header><span className={`attention-inspector-icon ${tone(decision.global_severity)}`}><ShieldCheck/></span><div><small>DÉCISION SÉLECTIONNÉE</small><h2>{decision.hive_name || "Ruche"}</h2></div><Badge tone={tone(decision.global_severity)}>{decision.global_severity}</Badge></header>
    <section className={`decision-summary ${tone(decision.global_severity)}`}><small>ÉTAT OPÉRATIONNEL PRODUIT</small><strong>{decision.global_severity}</strong><p>{decision.primary_reasons?.join(" · ") || "Aucune anomalie bloquante."}</p></section>
    <div className="local-decision-list"><span className="section-kicker">DÉCISIONS LOCALES</span>{localDecisions.length ? localDecisions.map(([domain, item]) => <article key={domain}><span><small>{domain.toUpperCase()}</small><b>{item.state}</b></span><Badge tone={tone(item.severity)}>{item.severity}</Badge></article>) : <p>Aucune sous-décision enregistrée.</p>}</div>
    <dl className="attention-details">
      <div><dt>Politique</dt><dd>{decision.policy_version || "—"}</dd></div>
      <div><dt>Évaluée à</dt><dd>{date(decision.evaluated_at)}</dd></div>
      <div><dt>Observée à</dt><dd>{date(decision.observed_at)}</dd></div>
      <div><dt>Domaines</dt><dd>{localDecisions.length}</dd></div>
    </dl>
    <section className="attention-reference"><small>ÉVÉNEMENT SOURCE</small><code>{decision.source_event_id || "—"}</code></section>
    <button type="button" className="btn primary full" onClick={() => openEvent(decision.source_event_id)} disabled={!decision.source_event_id}>Voir la preuve complète <CaretRight/></button>
  </aside>;
}

export function OperationalPoliciesPage({ data, go }) {
  const policies = data.policies || [];
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("ALL");
  const [sort, setSort] = useState("name");
  const [selectedId, setSelectedId] = useState(null);
  const familyOf = (policy) => policy.id.toUpperCase().includes("AGGREGATION") ? "AGGREGATION" : "LOCAL";
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const visible = policies
    .filter((policy) => family === "ALL" || familyOf(policy) === family)
    .filter((policy) => !normalizedQuery || searchable(
      policy.id, policy.description, policy.version, policy.inputs, policy.outputs,
    ).includes(normalizedQuery))
    .sort((left, right) => sort === "rules"
      ? right.rules - left.rules
      : sort === "version"
        ? String(right.version).localeCompare(String(left.version), "fr")
        : left.id.localeCompare(right.id, "fr"));
  const selected = visible.find((policy) => policy.id === selectedId) || visible[0] || null;
  const totalRules = policies.reduce((sum, policy) => sum + Number(policy.rules || 0), 0);
  const uniqueInputs = new Set(policies.flatMap((policy) => policy.inputs || [])).size;
  const versions = new Set(policies.map((policy) => policy.version).filter(Boolean)).size;

  return <><PageHeader eyebrow="PILIER 2 - TABLES DE DÉCISION" title="Politiques opérationnelles" subtitle="Catalogue en lecture seule des décisions déclaratives exécutées par le moteur DMN." actions={<button type="button" className="btn secondary" onClick={() => go?.("simulation")}><Flask/> Tester un scénario</button>}/>
    <div className="metric-row operational-metrics policy-metrics">
      <Metric icon={Cube} label="Modèles actifs" value={policies.length} sub="Décisions déployées" tone="purple"/>
      <Metric icon={ListChecks} label="Règles déclarées" value={totalRules} sub="Toutes les tables" tone="green"/>
      <Metric icon={SlidersHorizontal} label="Entrées distinctes" value={uniqueInputs} sub="Vocabulaire métier" tone="blue"/>
      <Metric icon={ShieldCheck} label="Versions actives" value={versions} sub="Politiques exécutables" tone="orange"/>
    </div>
    <section className="panel policy-dependency-map">
      <div className="panel-head"><div><span className="section-kicker">CHAÎNE DE DÉCISION</span><span className="live-dot">Modèles disponibles</span></div><Badge tone="neutral">LECTURE SEULE</Badge></div>
      <div className="policy-chain"><span><Broadcast/><small>ENTRÉE</small><b>Signaux admissibles</b></span><CaretRight/><span><ListChecks/><small>DÉCISIONS LOCALES</small><b>Énergie · Position · Couvercle</b></span><CaretRight/><span><Cube/><small>AGRÉGATION</small><b>Priorité de gravité</b></span><CaretRight/><span><ShieldCheck/><small>SORTIE</small><b>État opérationnel</b></span></div>
    </section>
    <section className="policy-workspace">
      <div className="panel policy-catalog">
        <div className="attention-toolbar policy-toolbar">
          <label className="attention-search"><span>Rechercher</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Modèle, entrée, sortie ou version…"/></label>
          <div className="attention-segments" aria-label="Filtrer les modèles">
            {[["ALL", "Tous"], ["LOCAL", "Décisions locales"], ["AGGREGATION", "Agrégation"]].map(([value, label]) => <button type="button" className={family === value ? "active" : ""} key={value} onClick={() => setFamily(value)}>{label}</button>)}
          </div>
          <label className="attention-sort"><SlidersHorizontal/><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Trier les modèles"><option value="name">Nom du modèle</option><option value="rules">Nombre de règles</option><option value="version">Version</option></select></label>
        </div>
        <div className="policy-catalog-head"><span>Modèle</span><span>Contrat d’entrée</span><span>Contrat de sortie</span><span>Règles</span><span>Version</span><span/></div>
        <div className="policy-catalog-rows">
          {visible.map((policy) => <button type="button" className={`policy-catalog-row ${selected?.id === policy.id ? "selected" : ""}`} key={policy.id} onClick={() => setSelectedId(policy.id)}>
            <span className={`policy-model-icon ${familyOf(policy).toLowerCase()}`}><Cube/></span>
            <span><b>{policy.id}</b><small>{policy.description}</small></span>
            <span className="policy-tags">{policy.inputs.map((input) => <code key={input}>{input}</code>)}</span>
            <span className="policy-tags outputs">{policy.outputs.map((output) => <code key={output}>{output}</code>)}</span>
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
  if (!policy) return <aside className="panel attention-inspector empty"><Cube/><b>Aucun modèle sélectionné</b><p>Sélectionnez une politique pour afficher son contrat.</p></aside>;
  return <aside className="panel policy-inspector">
    <header><span className={`attention-inspector-icon ${family === "AGGREGATION" ? "warn" : "ok"}`}><Cube/></span><div><small>MODÈLE DMN SÉLECTIONNÉ</small><h2>{policy.id}</h2></div><Badge tone="ok">ACTIF</Badge></header>
    <section className="policy-version"><span><small>VERSION DÉPLOYÉE</small><strong>{policy.version}</strong></span><span><small>FAMILLE</small><strong>{family === "AGGREGATION" ? "Agrégation" : "Décision locale"}</strong></span></section>
    <p className="policy-description">{policy.description}</p>
    <section className="policy-contract">
      <header><span>Entrées</span><CaretRight/><span>Sorties</span></header>
      <div><span>{policy.inputs.map((input) => <code key={input}>{input}</code>)}</span><i/><span>{policy.outputs.map((output) => <code key={output}>{output}</code>)}</span></div>
    </section>
    <section className="policy-rule-summary"><span className="section-kicker">CONTENU DÉCLARÉ</span><div><ListChecks/><span><b>{policy.rules} règles</b><small>Évaluées par la table de décision</small></span></div><p>Les conditions détaillées restent gouvernées par le modèle DMN déployé. Cette interface expose son contrat sans permettre une modification directe.</p></section>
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
    setFocusedHiveId(hiveId);
    setIsFleetFullscreen(true);
    setIsTwinSceneLoading(true);
    window.setTimeout(() => setIsTwinSceneLoading(false), 420);
  };
  const closeFleetFullscreen = () => {
    setFocusedHiveId(null);
    setIsTwinSceneLoading(false);
    setIsFleetFullscreen(false);
  };

  return <><PageHeader eyebrow="PILIER 3 - ETAT OPERATIONNEL" title="Operational Twins" subtitle="Etat courant construit uniquement a partir des observations fiables." actions={<button type="button" className="btn secondary" onClick={() => setIsFleetFullscreen(true)} disabled={!data.twins.length}><ArrowsOut/> Zoomer la flotte</button>}/>
    {twins.length ? <>{!isFleetFullscreen && <><OperationalTwinFleetWorkspace twins={twins} beekeeper={beekeeper} severity={fleetSeverity} query={fleetQuery} beekeeperOf={beekeeperOf} onBeekeeperChange={setBeekeeper} onSeverityChange={setFleetSeverity} onQueryChange={setFleetQuery} onSelectHive={openFleetTwin} onExpand={() => setIsFleetFullscreen(true)}/><div className="operational-twin-grid">{filteredTwins.map((twin) => <button className="panel operational-twin-card" key={twin.id} onClick={() => openFleetTwin(twin.hive_id)}><Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge><Cube size={30}/><small>RUCHE OPERATIONNELLE</small><h2>{twin.hive_name}</h2><p>Revision {twin.revision} · {date(twin.last_projected_at)}</p><div>{twin.signals.map((signal) => <span key={signal.signal_type} className={tone(signal.local_severity)}>{SIGNAL_LABELS[signal.signal_type] || signal.signal_type}</span>)}</div><CaretRight/></button>)}{!filteredTwins.length && <EmptyOperationalState title="Aucune ruche correspondante" text="Modifiez la recherche ou les filtres de supervision."/>}</div></>}</> : <EmptyOperationalState title="Aucun Operational Twin" text="La projection cree un Twin apres la premiere decision fiable."/>}
    {isFleetFullscreen && <section className={`fleet-fullscreen ${focusedTwin ? "drilldown" : ""}`} role="dialog" aria-modal="true" aria-label="Vue 3D agrandie de la flotte"><header><div><span className="section-kicker">{focusedTwin ? "OPERATIONAL TWIN" : "FLOTTE OPÉRATIONNELLE"}</span><h2>{focusedTwin ? focusedTwin.hive_name : beekeeper === "all" ? "Toutes les ruches" : beekeeper}</h2><p>{focusedTwin ? "État opérationnel fiable, coordination et scène Unity." : "Filtrez les apiculteurs, sélectionnez une ruche, puis consultez son Twin détaillé."}</p></div><div className="fleet-fullscreen-actions">{focusedTwin && <button type="button" className="btn secondary" onClick={() => setFocusedHiveId(null)}><ArrowLeft/> Retour au rucher</button>}<button type="button" className="btn secondary" onClick={closeFleetFullscreen}><ArrowsIn/> Réduire</button></div></header>{focusedTwin ? <><FleetTwinDrilldown key={focusedTwin.hive_id} twin={focusedTwin} onOpenCoordination={() => go?.("coordination")}/>{isTwinSceneLoading && <div className="fleet-drilldown-loading" role="status"><Cube size={30}/><strong>Chargement de la scène Unity</strong><span>Préparation du Twin {focusedTwin.hive_name}</span></div>}</> : <OperationalTwinFleetWorkspace twins={twins} beekeeper={beekeeper} severity={fleetSeverity} query={fleetQuery} beekeeperOf={beekeeperOf} onBeekeeperChange={setBeekeeper} onSeverityChange={setFleetSeverity} onQueryChange={setFleetQuery} onSelectHive={openFleetTwin} fullscreen/>}</section>}
  </>;
}

export function OperationalTwinDetailPage({ data, selectedHiveId, go }) {
  const twin = data.twins.find((item) => item.hive_id === selectedHiveId) || data.twins[0];
  const [selectedSignal, setSelectedSignal] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const [annotations, setAnnotations] = useState([]);
  const [annotationError, setAnnotationError] = useState("");
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayPeriod, setReplayPeriod] = useState("ALL");
  const [verificationContext, setVerificationContext] = useState(null);
  const [conversationSummary, setConversationSummary] = useState({ conversations: [], messageCount: 0 });
  const [conversationDockOpen, setConversationDockOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const replayFrames = buildReplayFrames(twin, filterReplayEvents(twin?.events, replayPeriod));

  useEffect(() => {
    let active = true;
    setAnnotations([]);
    setAnnotationError("");
    setConversationSummary({ conversations: [], messageCount: 0 });
    setConversationDockOpen(false);
    if (!twin?.hive_id) return undefined;
    getOperationalTwinAnnotations(twin.hive_id)
      .then((payload) => {
        if (active) setAnnotations(payload.annotations || []);
      })
      .catch(() => {
        if (active) setAnnotationError("Les annotations partagées sont momentanément indisponibles.");
      });
    return () => { active = false; };
  }, [twin?.hive_id]);

  useEffect(() => {
    if (!replayOpen || !replayPlaying || replayFrames.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setReplayIndex((current) => (current + 1) % replayFrames.length);
    }, 1400 / replaySpeed);
    return () => window.clearInterval(timer);
  }, [replayOpen, replayPlaying, replaySpeed, replayFrames.length]);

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

  if (!twin) return <><PageHeader eyebrow="OPERATIONAL TWIN" title="Aucun Twin disponible" subtitle="La premiere projection fiable creera cet etat."/><EmptyOperationalState title="Etat absent" text="Aucune ruche operationnelle n'est encore projetee."/></>;
  const active = twin.signals.find((signal) => signal.signal_type === selectedSignal) || twin.signals[0];
  const currentSensorStates = Object.fromEntries(twin.signals.map((signal) => [signal.signal_type, {
    state: signal.acquisition_status !== "OK" ? "unavailable" : signal.local_severity.toLowerCase(),
  }]));
  const replayFrame = replayOpen ? replayFrames[replayIndex] : null;
  const sensorStates = replayFrame ? replaySensorStates(replayFrame) : currentSensorStates;
  const displayedSeverity = replayFrame?.severity || twin.global_severity;
  const openAnnotation = () => setAnnotationOpen(true);
  const author = user?.full_name || user?.name || user?.email || "Technicien I-BEE";
  const startReplay = () => {
    setReplayIndex(0);
    setReplayPlaying(false);
    setReplayOpen(true);
  };
  const closeReplay = () => {
    setReplayPlaying(false);
    setReplayOpen(false);
  };
  const changeReplayPeriod = (period) => {
    setReplayPeriod(period);
    setReplayIndex(0);
    setReplayPlaying(false);
  };
  const replayConsole = (compact = false) => <ReplayConsole frames={replayFrames} index={replayIndex} playing={replayPlaying} speed={replaySpeed} onIndex={setReplayIndex} onPlaying={setReplayPlaying} onSpeed={setReplaySpeed} period={replayPeriod} onPeriodChange={changeReplayPeriod} onClose={closeReplay} compact={compact}/>;

  return <><PageHeader eyebrow="OPERATIONAL TWIN" title={twin.hive_name} subtitle="Representation 3D de l'etat operationnel fiable." actions={<><button className={`btn secondary ${replayOpen ? "active" : ""}`} disabled={!replayFrames.length} onClick={replayOpen ? closeReplay : startReplay}><Clock/> {replayOpen ? "Quitter le Replay" : "Mode Replay"}</button><button className="btn secondary" onClick={() => setIsFullscreen(true)}><ArrowsOut/> Agrandir</button><button className="btn primary" onClick={() => go("simulation")}><SlidersHorizontal/> Simuler une panne</button></>}/>
    <div className="twin-state-grid operational"><span><small>{replayOpen ? "SEVERITE REJOUEE" : "SEVERITE GLOBALE"}</small><Badge tone={tone(displayedSeverity)}>{displayedSeverity}</Badge></span><span><small>{replayOpen ? "INSTANT REJOUE" : "DERNIERE OBSERVATION"}</small><b>{date(replayFrame?.timestamp || twin.last_observed_at)}</b></span><span><small>REVISION</small><b>{twin.revision}</b></span><span><small>POLITIQUE</small><b>{twin.policy_version}</b></span></div>
      {replayOpen && replayConsole()}
      <div className="operational-twin-detail with-coordination"><section className="twin-stage"><UnityOperationalTwinScene selectedSensor={active?.signal_type} health={displayedSeverity.toLowerCase()} connectivity="online" sensorStates={sensorStates} onSelect={setSelectedSignal} onAddAnnotation={openAnnotation} messageCount={conversationSummary.messageCount} onOpenMessages={() => setConversationDockOpen(true)}/>{conversationDockOpen && <TwinConversationDock hiveName={twin.hive_name} conversations={conversationSummary.conversations} onClose={() => setConversationDockOpen(false)}/>}</section><TwinIncidentPanel twin={twin} signal={active} signals={twin.signals} onSelectSignal={setSelectedSignal} annotationSlot={<HiveAnnotations annotations={annotations} error={annotationError} onAdd={openAnnotation}/>} onOpenCoordination={() => go("coordination")} onStartLocalVerification={setVerificationContext} onMessageSummaryChange={setConversationSummary}/></div>
      {verificationContext && <VerificationRequestModal context={verificationContext} onClose={() => setVerificationContext(null)} onCreated={(verification) => { verificationContext.onCreated?.(verification); setVerificationContext(null); }}/>}
      {isFullscreen && <section className="twin-fullscreen" role="dialog" aria-modal="true" aria-label={`Vue détaillée de ${twin.hive_name}`}>
        <header className="twin-fullscreen-head"><div><span className="section-kicker">{replayOpen ? "REPLAY OPERATIONNEL" : "OPERATIONAL TWIN"}</span><h2>{twin.hive_name}</h2><p>{replayOpen ? "Reconstitution historique sans modification de l’état courant." : "État opérationnel fiable et signaux projetés."}</p></div><div className="twin-fullscreen-actions"><button type="button" className={`btn secondary ${replayOpen ? "active" : ""}`} disabled={!replayFrames.length} onClick={replayOpen ? closeReplay : startReplay}><Clock/> Replay</button><button type="button" className="btn secondary" onClick={() => setIsFullscreen(false)}><ArrowsIn/> Réduire</button></div></header>
        <div className="twin-fullscreen-body"><aside className="twin-fullscreen-menu"><div className="twin-fullscreen-health"><span className="section-kicker">{replayOpen ? "ÉTAT REJOUÉ" : "ÉTAT GLOBAL"}</span><Badge tone={tone(displayedSeverity)}>{displayedSeverity}</Badge><b>Révision {twin.revision}</b><small>{twin.policy_version}</small></div><div className="twin-fullscreen-stats"><span><small>Observation</small><b>{date(replayFrame?.timestamp || twin.last_observed_at)}</b></span><span><small>Connectivité</small><b>ONLINE</b></span></div><nav aria-label="Signaux opérationnels">{twin.signals.map((signal) => { const replayed = replayFrame?.signals[signal.signal_type]; const severity = replayed?.severity || signal.local_severity; return <button type="button" key={signal.signal_type} className={active?.signal_type === signal.signal_type ? "active" : ""} onClick={() => setSelectedSignal(signal.signal_type)}><span><b>{SIGNAL_LABELS[signal.signal_type]}</b><small>{replayed ? String(replayed.value) : signal.current_state}</small></span><Badge tone={tone(severity)}>{severity}</Badge></button>; })}</nav><HiveAnnotations annotations={annotations} error={annotationError} onAdd={openAnnotation} compact/><div className="twin-fullscreen-selected"><span className="section-kicker">SÉLECTION</span><b>{SIGNAL_LABELS[active?.signal_type]}</b><small>{active?.acquisition_status === "OK" ? "Acquisition conforme" : active?.acquisition_status}</small></div></aside><section className="twin-fullscreen-scene"><UnityOperationalTwinScene selectedSensor={active?.signal_type} health={displayedSeverity.toLowerCase()} connectivity="online" sensorStates={sensorStates} onSelect={setSelectedSignal} onAddAnnotation={openAnnotation} messageCount={conversationSummary.messageCount} onOpenMessages={() => setConversationDockOpen(true)}/>{conversationDockOpen && <TwinConversationDock hiveName={twin.hive_name} conversations={conversationSummary.conversations} onClose={() => setConversationDockOpen(false)}/>} {replayOpen && <div className="replay-fullscreen-console">{replayConsole(true)}</div>} {!replayOpen && <div className="twin-fullscreen-caption"><span>Glisser pour tourner</span><span>Clic droit pour ajouter une annotation</span></div>}</section><TwinIncidentPanel twin={twin} signal={active} signals={twin.signals} onSelectSignal={setSelectedSignal} onOpenCoordination={() => go("coordination")} onStartLocalVerification={setVerificationContext} onMessageSummaryChange={setConversationSummary}/></div>
      </section>}
      {annotationOpen && <AnnotationDialog hiveName={twin.hive_name} author={author} onClose={() => setAnnotationOpen(false)} onSave={saveAnnotation}/>}
  </>;
}

export function OperationalSimulationPage({ go, data }) {
  return <><PageHeader eyebrow="BAC A SABLE OPERATIONNEL" title="Laboratoire de simulation" subtitle="Évaluez une panne dans un contexte isolé, sans modifier le Twin de production." actions={<button className="btn secondary" onClick={() => go("twins")}>Retour aux Twins</button>}/>
    <SimulationLauncherCard twins={data?.twins || []} />
  </>;
}
