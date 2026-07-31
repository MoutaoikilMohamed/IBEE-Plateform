import { useEffect, useMemo, useReducer, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Clipboard, Clock3,
  Download, FileText, FlaskConical, History, LoaderCircle, Play, Radio,
  RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, X,
} from "lucide-react";
import { submitSimulation } from "./api/simulationApi";
import {
  biologicalFieldGroups, biologicalScenarios, defaultOperationalState, operationalFieldGroups,
  operationalScenarios, OPERATIONAL_SIGNAL_LABELS,
} from "./config/scenarios";
import {
  buildDomainPayloadPreview,
  buildSimulationPayload,
  validateSimulationPayload,
} from "./simulationPayloadBuilder";
import { initialSimulationState, simulationReducer, SimulationStep } from "./simulationReducer";
import "./simulation.css";

const DOMAIN_OPTIONS = [
  { id: "OPERATIONAL", title: "État opérationnel", description: "Évalue les cinq signaux TOR et les politiques de décision I-BEE.", icon: ShieldCheck, enabled: true },
  { id: "BIOLOGICAL", title: "État biologique", description: "Évalue séparément les mesures historiques, sans projection vers le Twin opérationnel.", icon: Radio, enabled: true },
];

const MODE_OPTIONS = [
  { id: "PREDEFINED_SCENARIO", title: "Scénario prédéfini", description: "Rejouer une panne documentée avec des paramètres cohérents.", icon: Play },
  { id: "MANUAL", title: "Configuration manuelle", description: "Construire un événement de test champ par champ.", icon: SlidersHorizontal },
];

const WIZARD_STEPS = [
  { step: SimulationStep.DOMAIN_SELECTION, label: "Domaine", short: "01", description: "Choisir le laboratoire" },
  { step: SimulationStep.MODE_SELECTION, label: "Mode", short: "02", description: "Scénario ou manuel" },
  { step: SimulationStep.CONFIGURATION, label: "Configuration", short: "03", description: "Configurer l'événement" },
  { step: SimulationStep.REVIEW, label: "Revue", short: "04", description: "Vérifier avant exécution" },
];

const HISTORY_STORAGE_KEY = "ibee.simulation.history";
const MIN_SIMULATION_LOADING_MS = 5000;

function formatError(error) {
  const detail = error?.response?.data?.detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(" ");
  return detail || error?.message || "La simulation n'a pas pu être envoyée.";
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(value);
  }
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function downloadFile(filename, content, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function buildSimulationReport({ result, payload, scenario, state, hiveName }) {
  const decision = result?.decision || {};
  return [
    "I-BEE — Rapport de simulation",
    `Date : ${formatDateTime(new Date().toISOString())}`,
    `Ruche : ${hiveName || state.target.hiveId || "—"}`,
    `Type de laboratoire : ${state.domain}`,
    `Mode : ${state.mode}`,
    `Scénario : ${state.mode === "MANUAL" ? "Configuration manuelle" : `${scenario?.id || "—"} — ${scenario?.name || ""}`}`,
    `Simulation ID : ${result?.simulationId || "—"}`,
    `Correlation ID : ${result?.correlationId || payload?.correlation_id || "—"}`,
    `Statut : ${result?.status || "ACCEPTED"}`,
    `Sévérité calculée : ${decision.globalSeverity || "—"}`,
    `Raisons principales : ${(decision.primaryReasons || []).join(" · ") || "Aucune"}`,
    "",
    "Payload projeté",
    JSON.stringify(payload, null, 2),
  ].join("\n");
}

function DomainCard({ option, selected, onSelect }) {
  const Icon = option.icon;
  return <button type="button" className={`simulation-choice ${selected ? "selected" : ""}`} onClick={() => onSelect(option.id)}>
    <span className="simulation-choice-icon"><Icon size={23} /></span><span><strong>{option.title}</strong><small>{option.description}</small></span>
    {selected && <CheckCircle2 size={20} aria-label="Sélectionné" />}
  </button>;
}

function ScenarioCard({ scenario, selected, onSelect }) {
  return <button type="button" onClick={() => onSelect(scenario.id)} className={`simulation-scenario-card severity-${scenario.severityHint.toLowerCase()} ${selected ? "selected" : ""}`}>
    <span className="scenario-category">{scenario.category}</span><strong>{scenario.name}</strong><small>{scenario.description}</small>
    <footer><span>{scenario.duration}</span><b>{scenario.severityHint}</b></footer>
  </button>;
}

function PayloadValidationBadge({ validation }) {
  return <span className={`payload-validation ${validation.valid ? "valid" : "invalid"}`}>
    {validation.valid ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}{validation.valid ? "Contrat prêt" : `${validation.errors.length} correction(s)`}
  </span>;
}

function JsonPayloadPreview({ payload, validation, label = "PAYLOAD CALCULÉ" }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };
  return <aside className="simulation-json-preview">
    <header><div><small>{label}</small><PayloadValidationBadge validation={validation} /></div><button type="button" onClick={copy} title="Copier le JSON"><Clipboard size={16} />{copied ? "Copié" : "Copier"}</button></header>
    <pre>{JSON.stringify(payload, null, 2)}</pre>
    {!validation.valid && <ul>{validation.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
  </aside>;
}

function HiveSelector({ twins, target, onChange }) {
  return <label className="simulation-field"><span>Ruche cible</span><select value={target.hiveId} onChange={(event) => {
    const twin = twins.find((item) => String(item.hive_id) === event.target.value);
    onChange({ hiveId: event.target.value, deviceId: twin ? String(twin.device_id) : "" });
  }}><option value="">Sélectionner une ruche</option>{twins.map((twin) => <option key={twin.id} value={twin.hive_id}>{twin.hive_name} · équipement {twin.device_id}</option>)}</select></label>;
}

function MeasurementSliderField({ label, unit, min, max, value, onChange }) {
  const numeric = Number(value ?? 0);
  return <label className="simulation-slider-field"><span><b>{label}</b><em>{numeric} {unit}</em></span><input type="range" min={min} max={max} step="0.1" value={numeric} onChange={(event) => onChange(Number(event.target.value))} /><small>{min} {unit}<i />{max} {unit}</small></label>;
}

function BinarySensorField({ signalType, value, status, onChange }) {
  const label = OPERATIONAL_SIGNAL_LABELS[signalType];
  return <article className="simulation-binary"><div><b>{label}</b><small>{signalType}</small></div><label className="simulation-switch"><input type="checkbox" checked={value === true} onChange={(event) => onChange({ value: event.target.checked })} /><i /><span>{value ? "Actif" : "Inactif"}</span></label><select value={status} onChange={(event) => onChange({ status: event.target.value })} aria-label={`Acquisition ${label}`}>{["OK", "FAULT", "DISCONNECTED", "DEFAULTED", "UNKNOWN"].map((option) => <option key={option}>{option}</option>)}</select></article>;
}

function EventFields({ values, onChange, includeLidDuration = true }) {
  return <section className="simulation-field-group"><h3>Événement</h3><div className="simulation-event-fields"><label className="simulation-field"><span>Horodatage observé</span><input type="datetime-local" value={values.observedAtLocal || ""} onChange={(event) => {
    const observedAt = event.target.value ? new Date(event.target.value).toISOString() : "";
    onChange({ observedAtLocal: event.target.value, observedAt });
  }} /></label><label className="simulation-field"><span>Numéro de séquence</span><input type="number" min="0" value={values.sequenceId ?? ""} onChange={(event) => onChange({ sequenceId: event.target.value })} /></label>{includeLidDuration && <label className="simulation-field"><span>Durée d'ouverture</span><input type="number" min="0" max="1440" value={values.lidOpenDurationMinutes ?? 0} onChange={(event) => onChange({ lidOpenDurationMinutes: event.target.value })} /><small>minutes</small></label>}<label className="simulation-field"><span>Correlation ID</span><input value={values.correlationId || ""} onChange={(event) => onChange({ correlationId: event.target.value })} /></label></div></section>;
}

function WizardStepLine({ currentStep, onJump }) {
  const currentIndex = WIZARD_STEPS.findIndex((item) => item.step === currentStep);
  return <div className="simulation-stepper" aria-label="Étapes du laboratoire de simulation">
    {WIZARD_STEPS.map((item, index) => {
      const state = index === currentIndex ? "current" : index < currentIndex ? "done" : "upcoming";
      return <button key={item.step} type="button" className={`simulation-stepper-item ${state}`} onClick={() => state !== "upcoming" && onJump?.(item.step)} disabled={state === "upcoming"}>
        <span className="simulation-stepper-node">{state === "done" ? <CheckCircle2 size={16} /> : item.short}</span>
        <span className="simulation-stepper-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
      </button>;
    })}
  </div>;
}

function SimulationSubmissionOverlay({ countdown }) {
  const progress = Math.max(0, Math.min(100, ((5 - countdown) / 5) * 100));
  return <div className="simulation-submission-overlay" role="status" aria-live="polite">
    <LoaderCircle size={34} />
    <b>Projection de la simulation en cours…</b>
    <span>Le moteur I-BEE compose l’événement, rejoue la décision et prépare le résultat isolé.</span>
    <div className="simulation-loading-milestones">
      <span className={countdown <= 5 ? "active" : ""}>Construction du contrat</span>
      <span className={countdown <= 3 ? "active" : ""}>Évaluation des règles</span>
      <span className={countdown <= 1 ? "active" : ""}>Préparation du résultat</span>
    </div>
    <div className="simulation-loading-bar"><i style={{ width: `${progress}%` }} /></div>
    <small>Résultat affiché dans {countdown} s</small>
  </div>;
}

function SimulationHistoryPanel({ history = [], onDownload }) {
  const entries = Array.isArray(history) ? history.filter(Boolean) : [];
  return <aside className="simulation-history-panel">
    <header>
      <div><span className="section-kicker">TRACE DU LABORATOIRE</span><h3>Historique des simulations</h3></div>
      <span className="simulation-history-count">{entries.length}</span>
    </header>
    {entries.length ? <div className="simulation-history-list">{entries.map((item) => <article key={item.id} className={`simulation-history-item ${String(item.severity || "NORMAL").toLowerCase()}`}>
      <div className="simulation-history-item-head"><strong>{item.hiveName}</strong><span>{item.severity || "NORMAL"}</span></div>
      <p>{item.scenarioName}</p>
      <small>{formatDateTime(item.createdAt)}</small>
      <footer>
        <span>{item.domain === "BIOLOGICAL" ? "Biologique" : "Opérationnel"}</span>
        <button type="button" onClick={() => onDownload(item)}><Download size={14} /> Rapport</button>
      </footer>
    </article>)}</div> : <div className="simulation-history-empty"><History size={18} /><p>Aucune simulation enregistrée pour le moment.</p></div>}
  </aside>;
}

function SimulationResultDialog({ result, payload, scenario, state, hiveName, onDownloadReport, onClose }) {
  const decision = result?.decision;
  return <section className="simulation-result-dialog" role="dialog" aria-modal="true" aria-label="Résultat de la simulation"><button type="button" className="simulation-dialog-close" onClick={onClose} aria-label="Fermer"><X size={19} /></button><span className="simulation-success-icon"><CheckCircle2 size={34} /></span><p>SIMULATION ACCEPTÉE</p><h2>Événement évalué</h2><div className="simulation-result-facts"><span><small>ID</small><b>{result?.simulationId || "—"}</b></span><span><small>Corrélation</small><b>{result?.correlationId || "—"}</b></span><span><small>Statut</small><b>{result?.status || "ACCEPTED"}</b></span><span><small>Ruche</small><b>{hiveName || state.target.hiveId || "—"}</b></span></div>{decision && <div className="simulation-result-decision"><span>Décision calculée</span><strong>{decision.globalSeverity}</strong><p>{(decision.primaryReasons || []).join(" · ") || "Aucune anomalie prioritaire."}</p></div>}<div className="simulation-result-actions"><button type="button" className="simulation-secondary-button" onClick={() => onDownloadReport({ result, payload, scenario, state, hiveName })}><FileText size={16} /> Télécharger le rapport</button><button type="button" className="simulation-primary-button" onClick={onClose}>Terminer</button></div></section>;
}

export function SimulationLauncherCard({ twins = [] }) {
  const safeTwins = Array.isArray(twins) ? twins.filter(Boolean) : [];
  const [state, dispatch] = useReducer(simulationReducer, initialSimulationState);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [countdown, setCountdown] = useState(5);
  const [history, setHistory] = useState(() => {
    if (typeof window === "undefined") return [];
    const parsed = safeJsonParse(window.localStorage.getItem(HISTORY_STORAGE_KEY), []);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  });
  const normalizedHistory = Array.isArray(history) ? history.filter(Boolean) : [];
  const scenarios = state.domain === "OPERATIONAL" ? operationalScenarios : biologicalScenarios;
  const scenario = scenarios.find((item) => item.id === state.scenarioId) || scenarios[0];
  const payload = useMemo(() => buildSimulationPayload(state, scenario), [state, scenario]);
  const contractPreview = useMemo(() => buildDomainPayloadPreview(payload), [payload]);
  const validation = useMemo(() => validateSimulationPayload(payload), [payload]);
  const isOpen = state.step !== SimulationStep.CLOSED;
  const selectedHive = safeTwins.find((item) => String(item.hive_id) === String(state.target.hiveId));

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(normalizedHistory));
    }
  }, [history]);

  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === "Escape" && isOpen && state.step !== SimulationStep.SUBMITTING) setCancelOpen(true); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, state.step]);

  useEffect(() => {
    if (state.step !== SimulationStep.SUBMITTING) return undefined;
    setCountdown(5);
    const interval = window.setInterval(() => {
      setCountdown((current) => current > 1 ? current - 1 : 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [state.step]);

  const open = () => {
    const twin = safeTwins[0];
    dispatch({ type: "OPEN", payload: { target: { hiveId: twin ? String(twin.hive_id) : "", deviceId: twin ? String(twin.device_id) : "" }, values: { observedAt: new Date().toISOString(), observedAtLocal: new Date().toISOString().slice(0, 16), sequenceId: Date.now(), correlationId: globalThis.crypto?.randomUUID?.() || `sim-${Date.now()}`, lidOpenDurationMinutes: 0 }, states: defaultOperationalState } });
  };

  const proceed = () => {
    if (state.step === SimulationStep.DOMAIN_SELECTION) return dispatch({ type: "NEXT", step: SimulationStep.MODE_SELECTION });
    if (state.step === SimulationStep.MODE_SELECTION) return dispatch({ type: "NEXT", step: SimulationStep.CONFIGURATION });
    if (state.step === SimulationStep.CONFIGURATION) return dispatch({ type: "NEXT", step: SimulationStep.REVIEW });
    if (state.step === SimulationStep.REVIEW) return submit();
  };

  const back = () => {
    const map = {
      [SimulationStep.MODE_SELECTION]: SimulationStep.DOMAIN_SELECTION,
      [SimulationStep.CONFIGURATION]: SimulationStep.MODE_SELECTION,
      [SimulationStep.REVIEW]: SimulationStep.CONFIGURATION,
    };
    dispatch({ type: "BACK", step: map[state.step] || SimulationStep.DOMAIN_SELECTION });
  };

  const jumpTo = (step) => dispatch({ type: "BACK", step });

  const closeRequest = () => {
    if (state.dirty) setCancelOpen(true);
    else dispatch({ type: "CLOSE" });
  };

  const persistHistory = (result) => {
    const entry = {
      id: `${result?.simulationId || "sim"}-${Date.now()}`,
      simulationId: result?.simulationId || null,
      correlationId: result?.correlationId || state.values.correlationId || null,
      createdAt: new Date().toISOString(),
      hiveName: selectedHive?.hive_name || state.target.hiveId || "Ruche simulée",
      domain: state.domain,
      mode: state.mode,
      scenarioName: state.mode === "MANUAL" ? "Configuration manuelle" : scenario?.name || scenario?.id || "Scénario",
      severity: result?.decision?.globalSeverity || "NORMAL",
      reasons: result?.decision?.primaryReasons || [],
      payload,
      result,
    };
    setHistory((current) => [entry, ...(Array.isArray(current) ? current.filter(Boolean) : [])].slice(0, 8));
  };

  const submit = async () => {
    if (!validation.valid) return dispatch({ type: "ERROR", error: validation.errors.join(" ") });
    dispatch({ type: "SUBMIT" });
    try {
      const [result] = await Promise.all([
        submitSimulation(payload),
        new Promise((resolve) => window.setTimeout(resolve, MIN_SIMULATION_LOADING_MS)),
      ]);
      persistHistory(result);
      dispatch({ type: "SUCCESS", result });
    } catch (error) {
      dispatch({ type: "ERROR", error: formatError(error) });
    }
  };

  const updateScenario = (scenarioId) => {
    const selected = scenarios.find((item) => item.id === scenarioId);
    dispatch({ type: "SCENARIO", scenarioId });
    if (selected) {
      dispatch({ type: "VALUES", values: selected.measurements || {} });
      dispatch({ type: "STATES", states: { ...defaultOperationalState, ...(selected.states || {}) } });
    }
  };

  const downloadReport = ({ result, payload, scenario, state, hiveName }) => {
    const report = buildSimulationReport({ result, payload, scenario, state, hiveName });
    downloadFile(`ibee-simulation-${(result?.simulationId || hiveName || "rapport").toString().replaceAll(" ", "-")}.txt`, report);
  };

  const downloadHistoryReport = (entry) => {
    const report = buildSimulationReport({
      result: entry.result,
      payload: entry.payload,
      scenario: { id: entry.scenarioName, name: entry.scenarioName },
      state: { target: { hiveId: entry.hiveName }, domain: entry.domain, mode: entry.mode },
      hiveName: entry.hiveName,
    });
    downloadFile(`ibee-history-${(entry.simulationId || entry.hiveName).toString().replaceAll(" ", "-")}.txt`, report);
  };

  const title = state.domain === "BIOLOGICAL" ? "Simulation biologique" : "Simulation opérationnelle";
  const fieldGroups = state.domain === "BIOLOGICAL" ? biologicalFieldGroups : operationalFieldGroups;

  return <section className="simulation-launcher-shell"><section className="simulation-launcher panel simulation-launcher-rich"><div className="simulation-launcher-copy"><span className="section-kicker">LABORATOIRE DE SIMULATION</span><h2>Tester une panne sans toucher à la production</h2><p>Un événement est composé, contrôlé et évalué dans un contexte isolé. Le Twin, les incidents et les historiques réels restent inchangés.</p><ul><li><ShieldCheck size={16} /> Contrat opérationnel explicite</li><li><Clock3 size={16} /> Horodatage et séquence contrôlés</li><li><FlaskConical size={16} /> Décision rejouable par scénario</li></ul></div><div className="simulation-launcher-action"><span>Mode isolé</span><button type="button" className="simulation-primary-button" onClick={open} disabled={!safeTwins.length}><FlaskConical size={18} /> Simuler une panne</button>{!safeTwins.length && <small>Une ruche opérationnelle doit être disponible pour lancer la simulation.</small>}</div></section><section className="simulation-launcher-lower"><div className="simulation-launcher-mini-stats panel"><article><b>{normalizedHistory.length}</b><small>simulations récentes</small></article><article><b>{safeTwins.length}</b><small>ruches simulables</small></article></div><SimulationHistoryPanel history={normalizedHistory} onDownload={downloadHistoryReport} /></section>
    {isOpen && state.step !== SimulationStep.SUCCESS && <div className="simulation-dialog-backdrop" role="presentation"><section className="simulation-wizard" role="dialog" aria-modal="true" aria-label="Laboratoire de simulation"><header className="simulation-wizard-head"><div><span className="section-kicker">LABORATOIRE ISOLÉ</span><h2>{title}</h2><p>Étape {Math.max(1, WIZARD_STEPS.findIndex((item) => item.step === state.step) + 1)} sur 4</p></div><button type="button" className="simulation-dialog-close" onClick={closeRequest} aria-label="Fermer"><X size={20} /></button></header><WizardStepLine currentStep={state.step} onJump={jumpTo} /><div className="simulation-wizard-body">
      {state.step === SimulationStep.DOMAIN_SELECTION && <section className="simulation-step"><h3>Quel domaine souhaitez-vous explorer ?</h3><p>Les deux contrats sont séparés. Le domaine biologique est évalué dans son laboratoire et ne modifie jamais le Twin opérationnel.</p><div className="simulation-choice-grid">{DOMAIN_OPTIONS.map((option) => <DomainCard key={option.id} option={option} selected={state.domain === option.id} onSelect={(domain) => dispatch({ type: "DOMAIN", domain, scenarioId: domain === "OPERATIONAL" ? operationalScenarios[0].id : biologicalScenarios[0].id })} />)}</div><div className="simulation-step-hint-card"><Sparkles size={18} /><div><b>Conseil</b><p>Commencez par le domaine opérationnel pour rejouer une panne ayant un impact visible sur le Twin et la coordination.</p></div></div></section>}
      {state.step === SimulationStep.MODE_SELECTION && <section className="simulation-step"><h3>Comment composer l'événement ?</h3><p>Choisissez un scénario documenté ou une configuration libre pour injecter votre propre cas.</p><div className="simulation-choice-grid">{MODE_OPTIONS.map((option) => <DomainCard key={option.id} option={option} selected={state.mode === option.id} onSelect={(mode) => dispatch({ type: "MODE", mode })} />)}</div></section>}
      {state.step === SimulationStep.CONFIGURATION && <section className="simulation-config-layout"><div className="simulation-config-form"><div className="simulation-config-banner"><div><span className="section-kicker">CONFIGURATION ACTIVE</span><h3>{selectedHive?.hive_name || "Choisissez une ruche"}</h3><p>{state.mode === "MANUAL" ? "Éditez chaque valeur et chaque signal pour composer le test." : "Sélectionnez une panne documentée puis ajustez les paramètres si nécessaire."}</p></div><div className="simulation-banner-badges"><span>{state.domain === "BIOLOGICAL" ? "Laboratoire biologique" : "Laboratoire opérationnel"}</span><span>{state.mode === "MANUAL" ? "Mode manuel" : "Scénario guidé"}</span></div></div><HiveSelector twins={safeTwins} target={state.target} onChange={(target) => dispatch({ type: "TARGET", target })} />{state.mode === "PREDEFINED_SCENARIO" && <><div className="scenario-catalog">{scenarios.map((item) => <ScenarioCard key={item.id} scenario={item} selected={state.scenarioId === item.id} onSelect={updateScenario} />)}</div><aside className="simulation-scenario-details"><span>{scenario.category}</span><h3>{scenario.name}</h3><p>{scenario.description}</p><b>Impact attendu : {scenario.severityHint}</b></aside></>}{state.mode === "MANUAL" && <>{fieldGroups.map((group) => <section className="simulation-field-group" key={group.id}><h3>{group.title}</h3><div className="simulation-slider-grid">{group.fields.map(([id, label, unit, min, max, fallback]) => <MeasurementSliderField key={id} label={label} unit={unit} min={min} max={max} value={state.values[id] ?? fallback} onChange={(value) => dispatch({ type: "VALUES", values: { [id]: value } })} />)}</div></section>)}{state.domain === "BIOLOGICAL" && <section className="simulation-field-group"><h3>Contact historique</h3><article className="simulation-binary"><div><b>Porte ouverte</b><small>door_open</small></div><label className="simulation-switch"><input type="checkbox" checked={state.values.doorOpen === true} onChange={(event) => dispatch({ type: "VALUES", values: { doorOpen: event.target.checked } })} /><i /><span>{state.values.doorOpen ? "Ouverte" : "Fermée"}</span></label></article></section>}{state.domain === "OPERATIONAL" && <section className="simulation-field-group"><h3>Signaux TOR opérationnels</h3>{Object.entries(OPERATIONAL_SIGNAL_LABELS).map(([signalType]) => <BinarySensorField key={signalType} signalType={signalType} value={state.states[signalType] ?? true} status={signalType === "LID_CLOSED" && state.states.doorSensorOnline === false ? "DISCONNECTED" : "OK"} onChange={({ value, status }) => dispatch({ type: "STATES", states: value === undefined ? { doorSensorOnline: status === "OK" } : { [signalType]: value } })} />)}</section>}<EventFields values={state.values} includeLidDuration={state.domain === "OPERATIONAL"} onChange={(values) => dispatch({ type: "VALUES", values })} /></>}</div><JsonPayloadPreview payload={contractPreview} label={state.domain === "BIOLOGICAL" ? "CONTRAT BIOLOGIQUE" : "CONTRAT OPÉRATIONNEL"} validation={validation} /></section>}
      {state.step === SimulationStep.REVIEW && <section className="simulation-review"><div><span className="section-kicker">REVUE AVANT EXÉCUTION</span><h3>{scenario.name}</h3><p>{state.domain === "BIOLOGICAL" ? "La politique biologique est évaluée dans un contexte isolé, sans projection vers le Twin opérationnel." : "L'API recevra cet événement avec la source SIMULATOR et l'évaluera sans persister de projection."}</p><dl><div><dt>Ruche</dt><dd>{selectedHive?.hive_name || state.target.hiveId}</dd></div><div><dt>Équipement</dt><dd>{state.target.deviceId}</dd></div><div><dt>Scénario</dt><dd>{state.mode === "MANUAL" ? "Manuel" : scenario.id}</dd></div><div><dt>Contrat</dt><dd>{state.domain === "BIOLOGICAL" ? "biological-measurement v1.0.0" : "operational-sensor v1.0.0"}</dd></div></dl><div className="simulation-review-insight"><Sparkles size={16} /><span>Le résultat sera affiché après une projection simulée de 5 secondes pour matérialiser le traitement du moteur.</span></div></div><JsonPayloadPreview payload={contractPreview} label={state.domain === "BIOLOGICAL" ? "CONTRAT BIOLOGIQUE" : "CONTRAT OPÉRATIONNEL"} validation={validation} /></section>}
      {state.step === SimulationStep.ERROR && <section className="simulation-error"><AlertTriangle size={28} /><h3>La simulation nécessite une correction</h3><p>{state.error}</p><button type="button" className="simulation-primary-button" onClick={() => dispatch({ type: "RETRY" })}><RefreshCw size={16} /> Revenir à la revue</button></section>}
      {state.step === SimulationStep.SUBMITTING && <SimulationSubmissionOverlay countdown={countdown} />}
    </div><footer className="simulation-wizard-footer">{[SimulationStep.MODE_SELECTION, SimulationStep.CONFIGURATION, SimulationStep.REVIEW].includes(state.step) && <button type="button" className="simulation-secondary-button" onClick={back}><ChevronLeft size={17} /> Retour</button>}<span />{state.step !== SimulationStep.SUBMITTING && state.step !== SimulationStep.ERROR && <button type="button" className="simulation-secondary-button" onClick={closeRequest}>Annuler</button>}{state.step !== SimulationStep.SUBMITTING && state.step !== SimulationStep.ERROR && <button type="button" className="simulation-primary-button" onClick={proceed}>{state.step === SimulationStep.REVIEW ? "Lancer la simulation" : "Continuer"}<ChevronRight size={17} /></button>}</footer></section></div>}
    {state.step === SimulationStep.SUCCESS && <div className="simulation-dialog-backdrop"><SimulationResultDialog result={state.result} payload={payload} scenario={scenario} state={state} hiveName={selectedHive?.hive_name} onDownloadReport={downloadReport} onClose={() => dispatch({ type: "CLOSE" })} /></div>}
    {cancelOpen && <div className="simulation-dialog-backdrop"><section className="simulation-confirm-dialog" role="dialog" aria-modal="true" aria-label="Annuler la simulation"><AlertTriangle size={27} /><h2>Abandonner la configuration ?</h2><p>Les paramètres saisis dans ce laboratoire seront perdus.</p><footer><button type="button" className="simulation-secondary-button" onClick={() => setCancelOpen(false)}>Continuer l'édition</button><button type="button" className="simulation-danger-button" onClick={() => { setCancelOpen(false); dispatch({ type: "CLOSE" }); }}>Abandonner</button></footer></section></div>}
  </section>;
}
