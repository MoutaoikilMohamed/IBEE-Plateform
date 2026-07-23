import { useMemo, useState } from "react";
import { simulateOperationalDecision } from "../../api/operationalTechnician";
import OperationalTwinScene from "../../features/twin3d/OperationalTwinScene";
import {
  Broadcast, CaretRight, Clock, Cube, Database, Door, Drop, Flask, HardDrives, House,
  ListChecks, Pulse, ShieldCheck, SlidersHorizontal, WarningCircle,
  Scales, Thermometer,
} from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";

const SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Couvercle",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Source de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
};

const INITIAL_SIGNALS = [
  { signal_type: "HIVE_AT_REFERENCE", value: true, acquisition_status: "OK" },
  { signal_type: "LID_CLOSED", value: true, acquisition_status: "OK" },
  { signal_type: "MAIN_POWER_PRESENT", value: true, acquisition_status: "OK" },
  { signal_type: "BACKUP_POWER_AVAILABLE", value: true, acquisition_status: "OK" },
  { signal_type: "INSIDE_GEOFENCE", value: true, acquisition_status: "OK" },
];

const BIOLOGICAL_MEASURES = [
  { id: "temperature", signal_type: "BIO_TEMPERATURE", label: "Température interne", component: "Boîtier IoT", value: "34,2 °C", note: "Plage favorable : 32 à 36 °C", state: "Stable", tone: "ok", icon: Thermometer, points: [54, 58, 61, 59, 63, 67, 65, 68] },
  { id: "humidity", signal_type: "BIO_HUMIDITY", label: "Humidité", component: "Module communication", value: "62 %", note: "Plage de confort : 50 à 70 %", state: "Stable", tone: "ok", icon: Drop, points: [46, 51, 48, 57, 59, 55, 62, 60] },
  { id: "weight", signal_type: "BIO_WEIGHT", label: "Poids", component: "Capteur de référence", value: "41,8 kg", note: "Variation sur 24 h : +0,3 kg", state: "À suivre", tone: "warn", icon: Scales, points: [39, 41, 44, 43, 48, 50, 49, 52] },
  { id: "battery", signal_type: "BIO_BATTERY", label: "Batterie", component: "Module batterie", value: "3,9 V", note: "Niveau électrique nominal", state: "Disponible", tone: "ok", icon: HardDrives, points: [72, 71, 70, 69, 67, 66, 65, 63] },
  { id: "door", signal_type: "BIO_DOOR", label: "Porte", component: "Contact couvercle", value: "Fermée", note: "Dernier changement : 11:42", state: "Normale", tone: "ok", icon: Door, points: [62, 62, 62, 62, 62, 62, 62, 62] },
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

function EmptyOperationalState({ title, text }) {
  return <section className="panel operational-empty"><Cube size={32}/><h2>{title}</h2><p>{text}</p></section>;
}

export function OperationalPipelinePage({ data, go, openEvent }) {
  const summary = data.summary;
  const stages = [
    ["1", "Sources", "ChirpStack ou TTN", "RECEPTION"],
    ["2", "Contrat", "Enveloppe technique", "STRUCTURE"],
    ["3", "Adapter", "OperationalObservationCommand", "NORMALISATION"],
    ["4", "Controle", "Identite et temporalite", "CONFIANCE"],
    ["5", "Decision", "Tables operationnelles", "SEVERITE"],
    ["6", "Operational Twin", "Etat fiable persiste", "PROJECTION"],
  ];
  return <>
    <PageHeader eyebrow="SUPERVISION OPERATIONNELLE" title="Pipeline IoT" subtitle="Une observation ne met à jour la ruche qu'après contrôle, décision et projection." actions={<button className="btn secondary" onClick={data.refresh}><Pulse/> Actualiser</button>}/>
    <div className="metric-row">
      <Metric icon={Broadcast} label="Décisions projetées" value={summary?.decisions_total ?? "—"} sub="Observations fiables" tone="green"/>
      <Metric icon={Cube} label="Twins opérationnels" value={summary?.twins_total ?? "—"} sub="Etats courants" tone="purple"/>
      <Metric icon={WarningCircle} label="Incidents visibles" value={summary?.incidents_open ?? "—"} sub="Warning et Critical" tone="orange"/>
      <Metric icon={ShieldCheck} label="Etats normaux" value={summary?.normal ?? "—"} sub="Ruches conformes" tone="green"/>
    </div>
    <section className="panel operational-pipeline-map">
      <div className="panel-head"><div><span className="section-kicker">PARCOURS DE CONFIANCE</span><span className="live-dot">Etat persiste</span></div><button className="text-btn" onClick={() => go("event")}>Voir un evenement <CaretRight/></button></div>
      <div className="operational-stage-row">{stages.map(([number, title, detail, status], index) => <div className="operational-stage" key={title}><span>{number}</span><strong>{title}</strong><small>{detail}</small><em>{status}</em>{index < stages.length - 1 && <i><CaretRight/></i>}</div>)}</div>
      <div className="operational-outcome-row"><span className="ok">NORMAL → Twin mis a jour</span><span className="warn">WARNING → Etat a surveiller</span><span className="bad">CRITICAL → Incident technique</span></div>
    </section>
    <div className="content-grid two-thirds">
      <section className="panel operational-table"><div className="panel-head"><span className="section-kicker">EVENEMENTS OPERATIONNELS RECENTS</span><button className="text-btn" onClick={() => go("incidents")}>Incidents <CaretRight/></button></div>
        {data.events.length ? data.events.slice(0, 8).map((event) => <button className="operational-list-row" key={event.id} onClick={() => openEvent(event.source_event_id)}><Badge tone={tone(event.severity)}>{event.severity}</Badge><span><b>{event.event_type.replaceAll("_", " ")}</b><small>{event.hive_name || "Ruche non resolue"} · {event.signal_type || "Etat global"}</small></span><em>{date(event.projected_at)}</em><CaretRight/></button>) : <EmptyOperationalState title="Aucun evenement operationnel" text="La premiere observation fiable creera le Twin et ses signaux TOR."/>}
      </section>
      <section className="panel operational-summary-card"><span className="section-kicker">ETAT DE FLOTTE</span><div className="severity-stack"><span><b>{summary?.normal ?? 0}</b> Normal</span><span><b>{summary?.degraded ?? 0}</b> Degrade</span><span><b>{summary?.warning ?? 0}</b> Warning</span><span><b>{summary?.critical ?? 0}</b> Critical</span></div><button className="btn full secondary" onClick={() => go("twins")}><Cube/> Ouvrir les Twins</button></section>
    </div>
  </>;
}

export function OperationalEventPage({ data, selectedEventId, go }) {
  const event = data.events.find((item) => item.source_event_id === selectedEventId) || data.events[0];
  const decision = data.decisions.find((item) => item.source_event_id === event?.source_event_id);
  if (!event) return <><PageHeader eyebrow="TRACE OPERATIONNELLE" title="Detail d'un evenement" subtitle="Lecture de la preuve de traitement."/><EmptyOperationalState title="Aucun evenement disponible" text="Le detail apparaitra apres la premiere projection operationnelle."/></>;
  const stages = ["Reception source", "Contrat technique", "Adaptation canonique", "Identite et temporalite", "Admissibilite", "Decision", "Projection Twin"];
  return <><PageHeader eyebrow="TRACE OPERATIONNELLE" title={`Evenement ${event.source_event_id}`} subtitle={`${event.hive_name || "Ruche"} · projete a ${date(event.projected_at)}`} actions={<button className="btn secondary" onClick={() => go("pipeline")}>Retour au pipeline</button>}/>
    <section className="panel event-stage-strip">{stages.map((stage, index) => <div key={stage} className={index === stages.length - 1 ? "current" : "done"}><b>{index + 1}</b><span>{stage}</span></div>)}</section>
    <div className="content-grid two-thirds"><section className="panel decision-detail"><span className="section-kicker">DECISION OPERATIONNELLE</span><h2><Badge tone={tone(event.severity)}>{event.severity}</Badge> {event.event_type.replaceAll("_", " ")}</h2><div className="detail-grid"><span><small>Signal concerne</small><b>{SIGNAL_LABELS[event.signal_type] || event.signal_type || "Etat global"}</b></span><span><small>Valeur precedente</small><b>{event.previous_value ?? "—"}</b></span><span><small>Nouvelle valeur</small><b>{event.new_value ?? "—"}</b></span><span><small>Politique</small><b>{decision?.policy_version || "operational-policy-v1"}</b></span></div><p className="reason-box">{event.reason_codes?.length ? event.reason_codes.join(" · ") : "Aucune raison bloquante enregistree."}</p></section>
      <aside className="panel"><span className="section-kicker">DECISIONS LOCALES</span>{Object.entries(decision?.local_decisions || {}).map(([domain, item]) => <div className="local-decision" key={domain}><span>{domain}</span><b>{item.state}</b><Badge tone={tone(item.severity)}>{item.severity}</Badge></div>)}</aside></div>
  </>;
}

export function OperationalGovernancePage({ data }) {
  return <><PageHeader eyebrow="PILIER 1 - CONFIANCE DES ENTREES" title="Gouvernance du pipeline" subtitle="Sources, contrats, adapters et identite du parcours operationnel." actions={<button className="btn secondary" onClick={data.refresh}><Pulse/> Actualiser</button>}/>
    <section className="panel operational-table"><div className="panel-head"><span className="section-kicker">SOURCES ET ADAPTERS</span></div>{data.sources.map((source) => <div className="operational-list-row" key={source.id}><Badge tone={tone(source.status)}>{source.status}</Badge><span><b>{source.name}</b><small>{source.transport} · {source.adapter}</small></span><em>{source.contract}</em></div>)}</section>
    <div className="content-grid two-thirds"><section className="panel"><span className="section-kicker">CONTRAT CANONIQUE</span>{data.contracts.map((contract) => <div className="contract-card" key={contract.id}><b>{contract.id}</b><Badge tone="ok">v{contract.version}</Badge><p>{contract.signals.map((signal) => SIGNAL_LABELS[signal]).join(" · ")}</p></div>)}</section><section className="panel"><span className="section-kicker">PROFILS OPERATIONNELS</span>{data.profiles.length ? data.profiles.map((profile) => <div className="local-decision" key={profile.id}><span>{profile.name}</span><b>v{profile.version}</b><Badge tone={profile.is_active ? "ok" : "neutral"}>{profile.is_active ? "ACTIF" : "INACTIF"}</Badge></div>) : <p className="empty-copy">Aucun profil n'est encore rattache a une ruche.</p>}</section></div>
  </>;
}

export function OperationalIncidentsPage({ data, openEvent }) {
  return <><PageHeader eyebrow="SUPERVISION TECHNIQUE" title="Incidents techniques" subtitle="Changements operationnels qui exigent une attention du technicien."/>
    <div className="metric-row"><Metric icon={WarningCircle} label="Incidents ouverts" value={data.summary?.incidents_open ?? "—"} sub="Transitions Warning et Critical" tone="orange"/><Metric icon={Clock} label="Derniers evenements" value={data.events.length} sub="Historique charge" tone="blue"/></div>
    <section className="panel operational-table">{data.incidents.length ? data.incidents.map((incident) => <button className="operational-list-row" key={incident.id} onClick={() => openEvent(incident.source_event_id)}><Badge tone={tone(incident.severity)}>{incident.severity}</Badge><span><b>{incident.event_type.replaceAll("_", " ")}</b><small>{incident.hive_name || "Ruche"} · {SIGNAL_LABELS[incident.signal_type] || incident.signal_type || "Etat global"}</small></span><em>{incident.reason_codes?.join(" · ") || "Diagnostic disponible"}</em><CaretRight/></button>) : <EmptyOperationalState title="Aucun incident operationnel" text="Les changements Warning et Critical apparaitront ici."/>}</section>
  </>;
}

export function OperationalDecisionsPage({ data, openEvent }) {
  return <><PageHeader eyebrow="PILIER 2 - DECISION OPERATIONNELLE" title="Centre de decisions" subtitle="Decisions calculees a partir des cinq signaux admissibles."/>
    <div className="metric-row"><Metric icon={ListChecks} label="Decisions evaluees" value={data.summary?.decisions_total ?? "—"} sub="Preuves persistantes" tone="green"/><Metric icon={ShieldCheck} label="Normales" value={data.summary?.normal ?? "—"} sub="Etat global courant" tone="green"/><Metric icon={WarningCircle} label="Critiques" value={data.summary?.critical ?? "—"} sub="Etat global courant" tone="orange"/></div>
    <section className="panel operational-table">{data.decisions.length ? data.decisions.map((decision) => <button className="operational-list-row" key={decision.id} onClick={() => openEvent(decision.source_event_id)}><Badge tone={tone(decision.global_severity)}>{decision.global_severity}</Badge><span><b>{decision.hive_name || "Ruche"}</b><small>{decision.primary_reasons.join(" · ") || "Aucune anomalie"}</small></span><em>{decision.policy_version} · {date(decision.evaluated_at)}</em><CaretRight/></button>) : <EmptyOperationalState title="Aucune decision persistante" text="Une decision apparait apres projection d'une observation operationnelle fiable."/>}</section>
  </>;
}

export function OperationalPoliciesPage({ data }) {
  return <><PageHeader eyebrow="PILIER 2 - TABLES DE DECISION" title="Politiques operationnelles" subtitle="Regles declaratives versionnees utilisees par le moteur de decision."/>
    <section className="panel operational-table"><div className="panel-head"><span className="section-kicker">MODELES DE DECISION LOCAUX</span><Badge tone="neutral">LECTURE SEULE</Badge></div>{data.policies.map((policy) => <div className="policy-row" key={policy.id}><Cube/><span><b>{policy.id}</b><small>{policy.description}</small></span><em>{policy.inputs.join(" + ")}</em><b>{policy.rules} regles</b><Badge tone="ok">v{policy.version}</Badge></div>)}</section>
  </>;
}

export function OperationalTwinsPage({ data, openTwin }) {
  return <><PageHeader eyebrow="PILIER 3 - ETAT OPERATIONNEL" title="Operational Twins" subtitle="Etat courant construit uniquement a partir des observations fiables."/>
    {data.twins.length ? <div className="operational-twin-grid">{data.twins.map((twin) => <button className="panel operational-twin-card" key={twin.id} onClick={() => openTwin(twin.hive_id)}><Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge><Cube size={30}/><small>RUCHE OPERATIONNELLE</small><h2>{twin.hive_name}</h2><p>Revision {twin.revision} · {date(twin.last_projected_at)}</p><div>{twin.signals.map((signal) => <span key={signal.signal_type} className={tone(signal.local_severity)}>{signal.signal_type.replaceAll("_", " ")}</span>)}</div><CaretRight/></button>)}</div> : <EmptyOperationalState title="Aucun Operational Twin" text="La projection cree un Twin apres la premiere decision fiable."/>}
  </>;
}

export function BiologicalStatePage() {
  const [selectedMeasure, setSelectedMeasure] = useState("BIO_TEMPERATURE");
  const activeMeasure = BIOLOGICAL_MEASURES.find((measure) => measure.signal_type === selectedMeasure) || BIOLOGICAL_MEASURES[0];
  const ActiveIcon = activeMeasure.icon;
  const sensorStates = Object.fromEntries(BIOLOGICAL_MEASURES.map((measure) => [measure.signal_type, { state: measure.tone === "warn" ? "warning" : "normal" }]));
  return <>
    <PageHeader
      eyebrow="SUIVI ENVIRONNEMENTAL"
      title="État biologique de la ruche"
      subtitle="Lecture locale des indicateurs d'environnement et d'équipement de la ruche."
    />
    <section className="biological-notice"><Database size={18}/><span><b>Jumeau biologique de démonstration.</b> Les composants du GLB servent de repères visuels ; cette vue locale ne modifie aucun état opérationnel fiable.</span></section>
    <div className="biological-overview">
      <section className="panel biological-health-card"><span className="section-kicker">SYNTHÈSE DE LA RUCHE</span><div><span className="biological-health-dot"/><p><b>Conditions globalement favorables</b><small>Les valeurs locales sont compatibles avec une activité normale de la ruche.</small></p></div><dl><div><dt>Dernière relève</dt><dd>11:57</dd></div><div><dt>Profil</dt><dd>Ruche standard</dd></div><div><dt>Source</dt><dd>Locale</dd></div></dl></section>
      <section className="panel biological-context-card"><span className="section-kicker">PÉRIMÈTRE</span><p>Cette page aide à visualiser les variables environnementales et les tendances utiles à l'apiculteur.</p><ul><li>Température et humidité</li><li>Poids et alimentation</li><li>État de la porte</li></ul></section>
    </div>
    <div className="biological-twin-layout"><section className="twin-stage"><OperationalTwinScene mode="biological" selectedSensor={activeMeasure.signal_type} health="normal" connectivity="online" sensorStates={sensorStates} onSelect={setSelectedMeasure}/></section><aside className="panel biological-inspector"><span className="section-kicker">MESURE SÉLECTIONNÉE</span><ActiveIcon size={26}/><h2>{activeMeasure.label}</h2><b>{activeMeasure.value}</b><p>Repère 3D : {activeMeasure.component}</p><Badge tone={activeMeasure.tone}>{activeMeasure.state}</Badge><small>Survolez un halo coloré dans la ruche pour afficher sa mesure.</small></aside></div>
    <section className="biological-measure-grid">{BIOLOGICAL_MEASURES.map((measure) => {
      const Icon = measure.icon;
      return <button type="button" className={`panel biological-measure ${measure.tone} ${activeMeasure.id === measure.id ? "selected" : ""}`} key={measure.id} onClick={() => setSelectedMeasure(measure.signal_type)}>
        <div className="biological-measure-head"><span><Icon size={20}/></span><Badge tone={measure.tone}>{measure.state}</Badge></div>
        <small>{measure.label.toUpperCase()}</small><strong>{measure.value}</strong><p>{measure.note}</p>
        <div className="biological-bars" aria-label={`Tendance locale de ${measure.label}`}>{measure.points.map((point, index) => <i key={index} style={{ height: `${point}%` }}/>)}</div>
      </button>;
    })}</section>
  </>;
}

export function OperationalTwinDetailPage({ data, selectedHiveId, go }) {
  const twin = data.twins.find((item) => item.hive_id === selectedHiveId) || data.twins[0];
  const [selectedSignal, setSelectedSignal] = useState(null);
  if (!twin) return <><PageHeader eyebrow="OPERATIONAL TWIN" title="Aucun Twin disponible" subtitle="La premiere projection fiable creera cet etat."/><EmptyOperationalState title="Etat absent" text="Aucune ruche operationnelle n'est encore projetee."/></>;
  const active = twin.signals.find((signal) => signal.signal_type === selectedSignal) || twin.signals[0];
  const sensorStates = Object.fromEntries(twin.signals.map((signal) => [signal.signal_type, {
    state: signal.acquisition_status !== "OK" ? "unavailable" : signal.local_severity.toLowerCase(),
  }]));
  return <><PageHeader eyebrow="OPERATIONAL TWIN" title={twin.hive_name} subtitle="Representation 3D de l'etat operationnel fiable." actions={<button className="btn primary" onClick={() => go("simulation")}><SlidersHorizontal/> Simuler une panne</button>}/>
    <div className="twin-state-grid operational"><span><small>SEVERITE GLOBALE</small><Badge tone={tone(twin.global_severity)}>{twin.global_severity}</Badge></span><span><small>DERNIERE OBSERVATION</small><b>{date(twin.last_observed_at)}</b></span><span><small>REVISION</small><b>{twin.revision}</b></span><span><small>POLITIQUE</small><b>{twin.policy_version}</b></span></div>
      <div className="operational-twin-detail"><section className="twin-stage"><OperationalTwinScene selectedSensor={active?.signal_type} health={twin.global_severity.toLowerCase()} connectivity="online" sensorStates={sensorStates} onSelect={setSelectedSignal}/></section><aside className="panel"><span className="section-kicker">SIGNAL SELECTIONNE</span>{active && <><h2>{SIGNAL_LABELS[active.signal_type]}</h2><div className="detail-grid"><span><small>Etat observe</small><b>{active.current_state}</b></span><span><small>Acquisition</small><b>{active.acquisition_status}</b></span><span><small>Etat local</small><b>{active.local_state}</b></span><span><small>Severite</small><Badge tone={tone(active.local_severity)}>{active.local_severity}</Badge></span></div></>}<div className="signal-selector">{twin.signals.map((signal) => <button key={signal.signal_type} className={active?.signal_type === signal.signal_type ? "active" : ""} onClick={() => setSelectedSignal(signal.signal_type)}>{SIGNAL_LABELS[signal.signal_type]}<Badge tone={tone(signal.local_severity)}>{signal.local_severity}</Badge></button>)}</div></aside></div>
  </>;
}

export function OperationalSimulationPage({ go }) {
  const [signals, setSignals] = useState(INITIAL_SIGNALS);
  const [lidDuration, setLidDuration] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const updateSignal = (type, key, value) => setSignals((current) => current.map((signal) => signal.signal_type === type ? { ...signal, [key]: value } : signal));
  const run = async () => { setLoading(true); try { setResult(await simulateOperationalDecision({ signals, lid_open_duration_minutes: lidDuration })); } finally { setLoading(false); } };
  return <><PageHeader eyebrow="BAC A SABLE OPERATIONNEL" title="Simuler une panne" subtitle="La meme politique est evaluee sans ecriture dans le Twin." actions={<button className="btn secondary" onClick={() => go("twins")}>Retour aux Twins</button>}/>
    <div className="simulation-banner"><Flask/><span><b>Simulation sans persistance.</b> Aucun Twin, evenement ou incident n'est modifie.</span></div>
    <div className="content-grid two-thirds"><section className="panel simulation-signals"><span className="section-kicker">SIGNATURE OPERATIONNELLE</span>{signals.map((signal) => <div className="simulation-signal" key={signal.signal_type}><span><b>{SIGNAL_LABELS[signal.signal_type]}</b><small>{signal.signal_type}</small></span><label><input type="checkbox" checked={signal.value === true} onChange={(event) => updateSignal(signal.signal_type, "value", event.target.checked)}/><i/>{signal.value ? "Actif" : "Inactif"}</label><select value={signal.acquisition_status} onChange={(event) => updateSignal(signal.signal_type, "acquisition_status", event.target.value)}>{["OK", "FAULT", "DISCONNECTED", "DEFAULTED", "UNKNOWN"].map((status) => <option key={status}>{status}</option>)}</select></div>)}<label className="sim-time-field"><span>Duree d'ouverture du couvercle</span><input type="number" min="0" max="1440" value={lidDuration} onChange={(event) => setLidDuration(Number(event.target.value))}/><small>minutes</small></label><button className="btn primary full" disabled={loading} onClick={run}><Flask/>{loading ? "Evaluation..." : "Evaluer la politique"}</button></section>
      <section className="panel simulation-result"><span className="section-kicker">RESULTAT SIMULE</span>{result ? <><h2><Badge tone={tone(result.global_severity)}>{result.global_severity}</Badge></h2>{Object.entries(result.local_decisions).map(([domain, decision]) => <div className="local-decision" key={domain}><span>{domain}</span><b>{decision.state}</b><Badge tone={tone(decision.severity)}>{decision.severity}</Badge></div>)}<p className="reason-box">{result.primary_reasons.join(" · ") || "Aucune anomalie bloquante."}</p></> : <p className="empty-copy">Configurez les cinq signaux puis evaluez le scenario.</p>}</section></div>
  </>;
}
