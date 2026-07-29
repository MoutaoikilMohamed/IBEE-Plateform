import { useState } from "react";
import { AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import AnomalyQualificationPanel from "./AnomalyQualificationPanel";
import IncidentCoordinationPanel from "./IncidentCoordinationPanel";
import { useSupervisorCoordination } from "./useCoordination";
import "./coordination.css";

export default function SupervisorCoordinationPage() {
  const coordination = useSupervisorCoordination();
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [tab, setTab] = useState("anomalies");
  return <div className="coordination-page">
    <header className="coordination-header"><div><span className="coord-kicker">COORDINATION OPÉRATIONNELLE</span><h1>Anomalies et incidents</h1><p>Qualification humaine, demandes locales et suivi des interventions autour du Twin fiable.</p></div><button type="button" className="coord-refresh" onClick={coordination.refresh} disabled={coordination.loading}><RefreshCw size={16}/> Actualiser</button></header>
    <section className="coordination-summary"><article><AlertTriangle size={20}/><span><small>Anomalies à qualifier</small><b>{coordination.anomalies.filter((item) => item.status === "DETECTED").length}</b></span></article><article><ShieldCheck size={20}/><span><small>Incidents actifs</small><b>{coordination.incidents.filter((item) => item.status !== "CLOSED").length}</b></span></article><article><span className="coord-legal">Twin fiable</span><span><small>Règle de sécurité</small><b>Preuve humaine ≠ projection</b></span></article></section>
    <div className="coordination-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === "anomalies"} className={tab === "anomalies" ? "active" : ""} onClick={() => setTab("anomalies")}>Qualifier les anomalies</button><button type="button" role="tab" aria-selected={tab === "incidents"} className={tab === "incidents" ? "active" : ""} onClick={() => setTab("incidents")}>Coordonner les incidents</button></div>
    {coordination.error && <div className="coord-error" role="alert">{typeof coordination.error === "string" ? coordination.error : "Une erreur est survenue."}</div>}
    {coordination.loading ? <div className="coord-skeleton" aria-label="Chargement de la coordination"><i/><i/><i/></div> : tab === "anomalies" ? <AnomalyQualificationPanel anomalies={coordination.anomalies} pending={coordination.pending} run={coordination.run} onIncidentCreated={(reference) => { setSelectedIncident(reference); setTab("incidents"); }}/> : <IncidentCoordinationPanel incidents={coordination.incidents} pending={coordination.pending} run={coordination.run} selectedReference={selectedIncident} onSelectedReference={setSelectedIncident}/>} 
  </div>;
}
