import { useEffect, useMemo, useState } from "react";
import { Settings2, ShieldCheck, Siren } from "lucide-react";
import {
  closeIncident,
  configureIncident,
  getSupervisorIncident,
} from "../../api/incidentCoordination";

function priorityTone(value) {
  const priority = String(value || "").toUpperCase();
  if (priority === "CRITICAL") return "critical";
  if (priority === "HIGH") return "high";
  if (priority === "MEDIUM") return "medium";
  if (priority === "LOW") return "low";
  return "neutral";
}

export default function IncidentCoordinationPanel({ incidents, pending, run, selectedReference, onSelectedReference }) {
  const [detail, setDetail] = useState(null);
  const [instructions, setInstructions] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const selected = incidents.find((incident) => incident.reference === selectedReference) || incidents[0] || null;
  const selectedReferenceId = selected?.reference;
  const shownDetail = selected ? detail : null;

  useEffect(() => {
    if (!selectedReferenceId) return undefined;
    getSupervisorIncident(selectedReferenceId)
      .then((payload) => {
        setDetail(payload);
        setInstructions(payload.instructions || "");
        setPriority(payload.priority || "MEDIUM");
      })
      .catch(() => setDetail(null));
    return undefined;
  }, [selectedReferenceId]);

  const submit = async (label, action) => {
    try {
      const result = await run(label, action);
      if (selected?.reference) setDetail(await getSupervisorIncident(selected.reference));
      return result;
    } catch {
      return null;
    }
  };

  const incidentStats = useMemo(() => ({
    open: incidents.filter((item) => item.status === "OPEN").length,
    inProgress: incidents.filter((item) => item.status === "IN_PROGRESS").length,
    closed: incidents.filter((item) => item.status === "CLOSED").length,
  }), [incidents]);

  return (
    <section className="coord-panel coord-panel-refined incident-panel">
      <header className="coord-panel-head">
        <div>
          <span className="coord-kicker">GESTION DE L’INCIDENT</span>
          <h2>Suivi des incidents</h2>
          <p>Le superviseur qualifie, documente et clôture les dossiers opérationnels.</p>
        </div>
        <div className="coord-panel-pills">
          <span>{incidentStats.open} ouverts</span>
          <span>{incidentStats.inProgress} en cours</span>
          <span>{incidentStats.closed} clôturés</span>
        </div>
      </header>

      <div className="incident-workspace coord-layout-refined">
        <aside className="coord-list incident-list">
          {incidents.map((incident) => (
            <button
              type="button"
              key={incident.reference}
              className={selected?.reference === incident.reference ? "selected" : ""}
              onClick={() => onSelectedReference?.(incident.reference)}
            >
              <span className={`coord-severity ${priorityTone(incident.priority)}`}><Siren size={16} /></span>
              <span>
                <b>{incident.reference}</b>
                <small>{incident.hive_name} · {incident.title}</small>
              </span>
              <em>{incident.status}</em>
            </button>
          ))}
          {!incidents.length && <p className="coord-empty">Aucun incident créé. Qualifiez d’abord une anomalie.</p>}
        </aside>

        <article className="incident-detail incident-detail-refined">
          {shownDetail ? (
            <>
              <header>
                <div>
                  <span className={`coord-status ${priorityTone(shownDetail.priority)}`}>{shownDetail.priority}</span>
                  <h3>{shownDetail.title}</h3>
                  <p>{shownDetail.hive_name} · version {shownDetail.version}</p>
                </div>
                <span className="coord-status neutral">{shownDetail.status}</span>
              </header>

              <div className="incident-top-facts">
                <span><small>Anomalies liées</small><b>{shownDetail.anomalies?.length || 0}</b></span>
                <span><small>Signaux actifs</small><b>{shownDetail.signals?.length || 0}</b></span>
                <span><small>Historique</small><b>{shownDetail.history?.length || 0}</b></span>
              </div>

              <div className="incident-columns incident-columns-refined">
                <section>
                  <h4><Settings2 size={16} /> Consignes</h4>
                  <label>
                    Priorité
                    <select value={priority} onChange={(event) => setPriority(event.target.value)}>
                      <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option>
                    </select>
                  </label>
                  <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Consignes de résolution" />
                  <button type="button" disabled={pending || shownDetail.status === "CLOSED"} onClick={() => submit(`configure-${shownDetail.reference}`, () => configureIncident(shownDetail.reference, { priority, instructions }))}>
                    Enregistrer les consignes
                  </button>
                </section>

                <section>
                  <h4><ShieldCheck size={16} /> Décision du superviseur</h4>
                  <p>La clôture est décidée directement par le superviseur et reste tracée dans l’historique de l’incident.</p>
                  <button type="button" className="primary" disabled={pending || shownDetail.status === "CLOSED"} onClick={() => submit(`close-${shownDetail.reference}`, () => closeIncident(shownDetail.reference, shownDetail.version))}>
                    Clôturer l’incident
                  </button>
                </section>
              </div>
            </>
          ) : <p className="coord-empty">Sélectionnez un incident.</p>}
        </article>
      </div>
    </section>
  );
}
