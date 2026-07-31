import { useMemo, useState } from "react";
import { AlertTriangle, ClipboardCheck, RefreshCw, ShieldCheck } from "lucide-react";
import AnomalyQualificationPanel from "./AnomalyQualificationPanel";
import IncidentCoordinationPanel from "./IncidentCoordinationPanel";
import { useSupervisorCoordination } from "./useCoordination";
import "./coordination.css";

export default function SupervisorCoordinationPage() {
  const coordination = useSupervisorCoordination();
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [tab, setTab] = useState("anomalies");

  const stats = useMemo(() => {
    const anomaliesToQualify = coordination.anomalies.filter((item) => item.status === "DETECTED").length;
    const activeIncidents = coordination.incidents.filter((item) => item.status !== "CLOSED").length;
    const criticalItems = coordination.anomalies.filter((item) => String(item.severity).toUpperCase() === "CRITICAL").length
      + coordination.incidents.filter((item) => String(item.priority).toUpperCase() === "CRITICAL").length;
    return { anomaliesToQualify, activeIncidents, criticalItems };
  }, [coordination.anomalies, coordination.incidents]);

  return (
    <div className="coordination-page coordination-page-refined">
      <header className="coordination-header coordination-hero">
        <div>
          <span className="coord-kicker">COORDINATION OPÉRATIONNELLE</span>
          <h1>Anomalies et incidents</h1>
          <p>
            Espace de qualification, de coordination et de suivi des dossiers opérationnels autour des ruches surveillées.
          </p>
          <div className="coord-header-chips" aria-label="Repères de coordination">
            <span>Qualification humaine</span>
            <span>Suivi contextuel</span>
            <span>Vérification locale</span>
            <span>Résolution pilotée</span>
          </div>
        </div>

        <div className="coord-header-actions">
          <button type="button" className="coord-refresh" onClick={coordination.refresh} disabled={coordination.loading}>
            <RefreshCw size={16} />
            <span>Actualiser</span>
          </button>
        </div>
      </header>

      <section className="coordination-summary coord-summary-refined">
        <article className="coord-summary-card emphasis-warning">
          <div className="coord-summary-icon"><AlertTriangle size={18} /></div>
          <div>
            <small>Anomalies à qualifier</small>
            <b>{stats.anomaliesToQualify}</b>
            <p>Éléments détectés en attente d’une décision du superviseur.</p>
          </div>
        </article>

        <article className="coord-summary-card emphasis-neutral">
          <div className="coord-summary-icon"><ShieldCheck size={18} /></div>
          <div>
            <small>Incidents actifs</small>
            <b>{stats.activeIncidents}</b>
            <p>Dossiers ouverts ou en cours de résolution opérationnelle.</p>
          </div>
        </article>

        <article className="coord-summary-card emphasis-critical">
          <div className="coord-summary-icon"><ClipboardCheck size={18} /></div>
          <div>
            <small>Priorités critiques</small>
            <b>{stats.criticalItems}</b>
            <p>Éléments critiques à garder dans la zone d’attention immédiate.</p>
          </div>
        </article>
      </section>

      <div className="coordination-tabs coord-tabs-refined" role="tablist" aria-label="Modes de coordination">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "anomalies"}
          className={tab === "anomalies" ? "active" : ""}
          onClick={() => setTab("anomalies")}
        >
          <span>Qualifier les anomalies</span>
          <small>{coordination.anomalies.length}</small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "incidents"}
          className={tab === "incidents" ? "active" : ""}
          onClick={() => setTab("incidents")}
        >
          <span>Coordonner les incidents</span>
          <small>{coordination.incidents.length}</small>
        </button>
      </div>

      {coordination.error && (
        <div className="coord-error" role="alert">
          {typeof coordination.error === "string" ? coordination.error : "Une erreur est survenue."}
        </div>
      )}

      {coordination.loading ? (
        <div className="coord-skeleton" aria-label="Chargement de la coordination">
          <i />
          <i />
          <i />
        </div>
      ) : tab === "anomalies" ? (
        <AnomalyQualificationPanel
          anomalies={coordination.anomalies}
          pending={coordination.pending}
          run={coordination.run}
          onIncidentCreated={(reference) => {
            setSelectedIncident(reference);
            setTab("incidents");
          }}
        />
      ) : (
        <IncidentCoordinationPanel
          incidents={coordination.incidents}
          pending={coordination.pending}
          run={coordination.run}
          selectedReference={selectedIncident}
          onSelectedReference={setSelectedIncident}
        />
      )}
    </div>
  );
}
