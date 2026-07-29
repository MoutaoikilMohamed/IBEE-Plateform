import { useEffect, useMemo, useReducer, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Clipboard, Clock3,
  FlaskConical, LoaderCircle, Play, Radio, RefreshCw, ShieldCheck, SlidersHorizontal,
  X,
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

function formatError(error) {
  const detail = error?.response?.data?.detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(" ");
  return detail || error?.message || "La simulation n'a pas pu être envoyée.";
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

function MeasurementSliderField({ id, label, unit, min, max, value, onChange }) {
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

function SimulationSubmissionOverlay() {
  return <div className="simulation-submission-overlay" role="status" aria-live="polite"><LoaderCircle size={30} /><b>Transmission de l'événement simulé</b><span>Le moteur I-BEE évalue le scénario dans un contexte isolé.</span></div>;
}

function SimulationResultDialog({ result, onClose }) {
  const decision = result?.decision;
  return <section className="simulation-result-dialog" role="dialog" aria-modal="true" aria-label="Résultat de la simulation"><button type="button" className="simulation-dialog-close" onClick={onClose} aria-label="Fermer"><X size={19} /></button><span className="simulation-success-icon"><CheckCircle2 size={34} /></span><p>SIMULATION ACCEPTÉE</p><h2>Événement évalué</h2><div className="simulation-result-facts"><span><small>ID</small><b>{result?.simulationId || "—"}</b></span><span><small>Corrélation</small><b>{result?.correlationId || "—"}</b></span><span><small>Statut</small><b>{result?.status || "ACCEPTED"}</b></span></div>{decision && <div className="simulation-result-decision"><span>Décision calculée</span><strong>{decision.globalSeverity}</strong><p>{(decision.primaryReasons || []).join(" · ") || "Aucune anomalie prioritaire."}</p></div>}<button type="button" className="simulation-primary-button" onClick={onClose}>Terminer</button></section>;
}

export function SimulationLauncherCard({ twins = [] }) {
  const [state, dispatch] = useReducer(simulationReducer, initialSimulationState);
  const [cancelOpen, setCancelOpen] = useState(false);
  const scenarios = state.domain === "OPERATIONAL" ? operationalScenarios : biologicalScenarios;
  const scenario = scenarios.find((item) => item.id === state.scenarioId) || scenarios[0];
  const payload = useMemo(() => buildSimulationPayload(state, scenario), [state, scenario]);
  const contractPreview = useMemo(() => buildDomainPayloadPreview(payload), [payload]);
  const validation = useMemo(() => validateSimulationPayload(payload), [payload]);
  const isOpen = state.step !== SimulationStep.CLOSED;

  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === "Escape" && isOpen && state.step !== SimulationStep.SUBMITTING) setCancelOpen(true); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, state.step]);

  const open = () => {
    const twin = twins[0];
    dispatch({ type: "OPEN", payload: { target: { hiveId: twin ? String(twin.hive_id) : "", deviceId: twin ? String(twin.device_id) : "" }, values: { observedAt: new Date().toISOString(), observedAtLocal: new Date().toISOString().slice(0, 16), sequenceId: Date.now(), correlationId: globalThis.crypto?.randomUUID?.() || `sim-${Date.now()}`, lidOpenDurationMinutes: 0 }, states: defaultOperationalState } });
  };
  const proceed = () => {
    if (state.step === SimulationStep.DOMAIN_SELECTION) return dispatch({ type: "NEXT", step: SimulationStep.MODE_SELECTION });
    if (state.step === SimulationStep.MODE_SELECTION) return dispatch({ type: "NEXT", step: SimulationStep.CONFIGURATION });
    if (state.step === SimulationStep.CONFIGURATION) return dispatch({ type: "NEXT", step: SimulationStep.REVIEW });
    if (state.step === SimulationStep.REVIEW) return submit();
  };
  const back = () => {
    const map = { [SimulationStep.MODE_SELECTION]: SimulationStep.DOMAIN_SELECTION, [SimulationStep.CONFIGURATION]: SimulationStep.MODE_SELECTION, [SimulationStep.REVIEW]: SimulationStep.CONFIGURATION };
    dispatch({ type: "BACK", step: map[state.step] || SimulationStep.DOMAIN_SELECTION });
  };
  const closeRequest = () => { if (state.dirty) setCancelOpen(true); else dispatch({ type: "CLOSE" }); };
  const submit = async () => {
    if (!validation.valid) return dispatch({ type: "ERROR", error: validation.errors.join(" ") });
    dispatch({ type: "SUBMIT" });
    try { dispatch({ type: "SUCCESS", result: await submitSimulation(payload) }); } catch (error) { dispatch({ type: "ERROR", error: formatError(error) }); }
  };
  const updateScenario = (scenarioId) => { const selected = scenarios.find((item) => item.id === scenarioId); dispatch({ type: "SCENARIO", scenarioId }); if (selected) { dispatch({ type: "VALUES", values: selected.measurements || {} }); dispatch({ type: "STATES", states: { ...defaultOperationalState, ...(selected.states || {}) } }); } };
  const title = state.domain === "BIOLOGICAL" ? "Simulation biologique" : "Simulation opérationnelle";
  const fieldGroups = state.domain === "BIOLOGICAL" ? biologicalFieldGroups : operationalFieldGroups;

  return <section className="simulation-launcher panel"><div className="simulation-launcher-copy"><span className="section-kicker">LABORATOIRE DE SIMULATION</span><h2>Tester une panne sans toucher à la production</h2><p>Un événement est composé, contrôlé et évalué dans un contexte isolé. Le Twin, les incidents et les historiques réels restent inchangés.</p><ul><li><ShieldCheck size={16} /> Contrat opérationnel explicite</li><li><Clock3 size={16} /> Horodatage et séquence contrôlés</li><li><FlaskConical size={16} /> Décision rejouable par scénario</li></ul></div><div className="simulation-launcher-action"><span>Mode isolé</span><button type="button" className="simulation-primary-button" onClick={open} disabled={!twins.length}><FlaskConical size={18} /> Simuler une panne</button>{!twins.length && <small>Une ruche opérationnelle doit être disponible pour lancer la simulation.</small>}</div>
    {isOpen && state.step !== SimulationStep.SUCCESS && <div className="simulation-dialog-backdrop" role="presentation"><section className="simulation-wizard" role="dialog" aria-modal="true" aria-label="Laboratoire de simulation"><header className="simulation-wizard-head"><div><span className="section-kicker">LABORATOIRE ISOLÉ</span><h2>{title}</h2><p>Étape {Math.min(4, Math.max(1, Object.values(SimulationStep).indexOf(state.step)))} sur 4</p></div><button type="button" className="simulation-dialog-close" onClick={closeRequest} aria-label="Fermer"><X size={20} /></button></header><div className="simulation-progress"><i className={state.step === SimulationStep.DOMAIN_SELECTION ? "active" : "done"} /><i className={[SimulationStep.MODE_SELECTION, SimulationStep.CONFIGURATION, SimulationStep.REVIEW, SimulationStep.SUBMITTING].includes(state.step) ? "active" : ""} /><i className={[SimulationStep.CONFIGURATION, SimulationStep.REVIEW, SimulationStep.SUBMITTING].includes(state.step) ? "active" : ""} /><i className={[SimulationStep.REVIEW, SimulationStep.SUBMITTING].includes(state.step) ? "active" : ""} /></div><div className="simulation-wizard-body">
      {state.step === SimulationStep.DOMAIN_SELECTION && <section className="simulation-step"><h3>Quel domaine souhaitez-vous explorer ?</h3><p>Les deux contrats sont séparés. Le domaine biologique est évalué dans son laboratoire et ne modifie jamais le Twin opérationnel.</p><div className="simulation-choice-grid">{DOMAIN_OPTIONS.map((option) => <DomainCard key={option.id} option={option} selected={state.domain === option.id} onSelect={(domain) => dispatch({ type: "DOMAIN", domain, scenarioId: domain === "OPERATIONAL" ? operationalScenarios[0].id : biologicalScenarios[0].id })} />)}</div></section>}
      {state.step === SimulationStep.MODE_SELECTION && <section className="simulation-step"><h3>Comment composer l'événement ?</h3><div className="simulation-choice-grid">{MODE_OPTIONS.map((option) => <DomainCard key={option.id} option={option} selected={state.mode === option.id} onSelect={(mode) => dispatch({ type: "MODE", mode })} />)}</div></section>}
      {state.step === SimulationStep.CONFIGURATION && <section className="simulation-config-layout"><div className="simulation-config-form"><HiveSelector twins={twins} target={state.target} onChange={(target) => dispatch({ type: "TARGET", target })} />{state.mode === "PREDEFINED_SCENARIO" && <><div className="scenario-catalog">{scenarios.map((item) => <ScenarioCard key={item.id} scenario={item} selected={state.scenarioId === item.id} onSelect={updateScenario} />)}</div><aside className="simulation-scenario-details"><span>{scenario.category}</span><h3>{scenario.name}</h3><p>{scenario.description}</p><b>Impact attendu : {scenario.severityHint}</b></aside></>}{state.mode === "MANUAL" && <>{fieldGroups.map((group) => <section className="simulation-field-group" key={group.id}><h3>{group.title}</h3><div className="simulation-slider-grid">{group.fields.map(([id, label, unit, min, max, fallback]) => <MeasurementSliderField key={id} id={id} label={label} unit={unit} min={min} max={max} value={state.values[id] ?? fallback} onChange={(value) => dispatch({ type: "VALUES", values: { [id]: value } })} />)}</div></section>)}{state.domain === "BIOLOGICAL" && <section className="simulation-field-group"><h3>Contact historique</h3><article className="simulation-binary"><div><b>Porte ouverte</b><small>door_open</small></div><label className="simulation-switch"><input type="checkbox" checked={state.values.doorOpen === true} onChange={(event) => dispatch({ type: "VALUES", values: { doorOpen: event.target.checked } })} /><i /><span>{state.values.doorOpen ? "Ouverte" : "Fermée"}</span></label></article></section>}{state.domain === "OPERATIONAL" && <section className="simulation-field-group"><h3>Signaux TOR opérationnels</h3>{Object.entries(OPERATIONAL_SIGNAL_LABELS).map(([signalType]) => <BinarySensorField key={signalType} signalType={signalType} value={state.states[signalType] ?? true} status={signalType === "LID_CLOSED" && state.states.doorSensorOnline === false ? "DISCONNECTED" : "OK"} onChange={({ value, status }) => dispatch({ type: "STATES", states: value === undefined ? { doorSensorOnline: status === "OK" } : { [signalType]: value } })} />)}</section>}<EventFields values={state.values} includeLidDuration={state.domain === "OPERATIONAL"} onChange={(values) => dispatch({ type: "VALUES", values })} /></>}</div><JsonPayloadPreview payload={contractPreview} label={state.domain === "BIOLOGICAL" ? "CONTRAT BIOLOGIQUE" : "CONTRAT OPÉRATIONNEL"} validation={validation} /></section>}
      {state.step === SimulationStep.REVIEW && <section className="simulation-review"><div><span className="section-kicker">REVUE AVANT EXÉCUTION</span><h3>{scenario.name}</h3><p>{state.domain === "BIOLOGICAL" ? "La politique biologique est évaluée dans un contexte isolé, sans projection vers le Twin opérationnel." : "L'API recevra cet événement avec la source SIMULATOR et l'évaluera sans persister de projection."}</p><dl><div><dt>Ruche</dt><dd>{state.target.hiveId}</dd></div><div><dt>Équipement</dt><dd>{state.target.deviceId}</dd></div><div><dt>Scénario</dt><dd>{state.mode === "MANUAL" ? "Manuel" : scenario.id}</dd></div><div><dt>Contrat</dt><dd>{state.domain === "BIOLOGICAL" ? "biological-measurement v1.0.0" : "operational-sensor v1.0.0"}</dd></div></dl></div><JsonPayloadPreview payload={contractPreview} label={state.domain === "BIOLOGICAL" ? "CONTRAT BIOLOGIQUE" : "CONTRAT OPÉRATIONNEL"} validation={validation} /></section>}
      {state.step === SimulationStep.ERROR && <section className="simulation-error"><AlertTriangle size={28} /><h3>La simulation nécessite une correction</h3><p>{state.error}</p><button type="button" className="simulation-primary-button" onClick={() => dispatch({ type: "RETRY" })}><RefreshCw size={16} /> Revenir à la revue</button></section>}
      {state.step === SimulationStep.SUBMITTING && <SimulationSubmissionOverlay />}
    </div><footer className="simulation-wizard-footer">{[SimulationStep.MODE_SELECTION, SimulationStep.CONFIGURATION, SimulationStep.REVIEW].includes(state.step) && <button type="button" className="simulation-secondary-button" onClick={back}><ChevronLeft size={17} /> Retour</button>}<span /><button type="button" className="simulation-secondary-button" onClick={closeRequest}>Annuler</button>{state.step !== SimulationStep.SUBMITTING && state.step !== SimulationStep.ERROR && <button type="button" className="simulation-primary-button" onClick={proceed}>{state.step === SimulationStep.REVIEW ? "Lancer la simulation" : "Continuer"}<ChevronRight size={17} /></button>}</footer></section></div>}
    {state.step === SimulationStep.SUCCESS && <div className="simulation-dialog-backdrop"><SimulationResultDialog result={state.result} onClose={() => dispatch({ type: "CLOSE" })} /></div>}
    {cancelOpen && <div className="simulation-dialog-backdrop"><section className="simulation-confirm-dialog" role="dialog" aria-modal="true" aria-label="Annuler la simulation"><AlertTriangle size={27} /><h2>Abandonner la configuration ?</h2><p>Les paramètres saisis dans ce laboratoire seront perdus.</p><footer><button type="button" className="simulation-secondary-button" onClick={() => setCancelOpen(false)}>Continuer l'édition</button><button type="button" className="simulation-danger-button" onClick={() => dispatch({ type: "CLOSE" })}>Abandonner</button></footer></section></div>}
  </section>;
}
