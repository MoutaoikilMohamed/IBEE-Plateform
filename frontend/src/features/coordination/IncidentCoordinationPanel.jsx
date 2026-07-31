import { useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Settings2, ShieldCheck, Wrench } from "lucide-react";
import {
  closeIncident,
  configureIncident,
  getSupervisorIncident,
  requestLocalVerification,
  reviewLocalVerification,
  validateIncidentResolution,
} from "../../api/incidentCoordination";

const DEFAULT_ITEMS = [
  { code: "LID", label: "Vérifier la fermeture du couvercle", required: true },
  { code: "POWER", label: "Vérifier l'alimentation apparente", required: true },
  { code: "ACCESS", label: "Vérifier l'accès et l'environnement de la ruche", required: false },
];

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
  const [reason, setReason] = useState("");
  const selected = incidents.find((incident) => incident.reference === selectedReference) || incidents[0] || null;

  useEffect(() => {
    if (!selected) return;
    onSelectedReference?.(selected.reference);
    getSupervisorIncident(selected.reference)
      .then((payload) => {
        setDetail(payload);
        setInstructions(payload.instructions || "");
        setPriority(payload.priority || "MEDIUM");
      })
      .catch(() => setDetail(null));
  }, [selected?.reference]);

  const submit = async (label, action) => {
    try {
      const result = await run(label, action);
      if (selected?.reference) {
        setDetail(await getSupervisorIncident(selected.reference));
      }
      return result;
    } catch {
      return null;
    }
  };

  const pendingReview = detail?.verifications?.find((item) => item.status === "DECLARED");
  const verifiedVerification = detail?.verifications?.find((item) => item.status === "VERIFIED");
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
          <h2>Coordination de la résolution</h2>
          <p>Orchestrez les consignes, la vérification locale et l’intervention jusqu’à la résolution du dossier.</p>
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
              <span className={`coord-severity ${priorityTone(incident.priority)}`}>
                <Wrench size={16} />
              </span>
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
          {detail ? (
            <>
              <header>
                <div>
                  <span className={`coord-status ${priorityTone(detail.priority)}`}>{detail.priority}</span>
                  <h3>{detail.title}</h3>
                  <p>{detail.hive_name} · version {detail.version}</p>
                </div>
                <span className="coord-status neutral">{detail.status}</span>
              </header>

              <div className="incident-top-facts">
                <span><small>Vérifications</small><b>{detail.verifications?.length || 0}</b></span>
                <span><small>Demandes locales</small><b>{detail.verifications?.length || 0}</b></span>
                <span><small>Retour opérationnel</small><b>{detail.operational_return || "PENDING"}</b></span>
              </div>

              <div className="incident-columns incident-columns-refined">
                <section>
                  <h4><Settings2 size={16} /> Consignes</h4>
                  <label>
                    Priorité
                    <select value={priority} onChange={(event) => setPriority(event.target.value)}>
                      <option>LOW</option>
                      <option>MEDIUM</option>
                      <option>HIGH</option>
                      <option>CRITICAL</option>
                    </select>
                  </label>
                  <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Consignes pour la résolution" />
                  <button type="button" disabled={pending} onClick={() => submit(`configure-${detail.reference}`, () => configureIncident(detail.reference, { priority, instructions }))}>
                    Enregistrer les consignes
                  </button>
                </section>

                <section>
                  <h4><ClipboardCheck size={16} /> Vérification locale</h4>
                  <p>{detail.verifications?.length || 0} demande(s) · retour : <b>{detail.operational_return}</b></p>
                  <textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motif de la vérification locale" />
                  <button type="button" disabled={!reason.trim() || pending} onClick={() => submit(`verification-${detail.reference}`, () => requestLocalVerification(detail.reference, { reason, instructions, priority, items: DEFAULT_ITEMS }))}>
                    Demander à l’apiculteur
                  </button>
                  <div className="coord-inline-note">
                    <span>Étapes proposées</span>
                    <ul>
                      <li>Décrire le défaut observé</li>
                      <li>Demander une vérification terrain contextualisée</li>
                      <li>Attendre la confirmation IoT avant clôture</li>
                    </ul>
                  </div>
                </section>
              </div>

              <section className="incident-review incident-review-refined">
                <div>
                  <h4><ShieldCheck size={16} /> Validation finale</h4>
                  <p>
                    {pendingReview
                      ? `Déclaration ${pendingReview.reference} disponible. Vérifiez si de nouvelles observations IoT confirment le retour opérationnel.`
                      : verifiedVerification
                        ? `Retour IoT confirmé par ${verifiedVerification.reference}.`
                        : "Aucune déclaration apiculteur à examiner."}
                  </p>
                </div>
                <div>
                  {pendingReview && (
                    <button type="button" disabled={pending} onClick={() => submit(`review-${detail.reference}`, () => reviewLocalVerification(pendingReview.reference))}>
                      Évaluer les nouvelles observations
                    </button>
                  )}
                  {verifiedVerification && (
                    <button type="button" disabled={pending} onClick={() => submit(`validate-${detail.reference}`, () => validateIncidentResolution(detail.reference, verifiedVerification.reference))}>
                      Valider le retour opérationnel
                    </button>
                  )}
                  <button type="button" className="primary" disabled={pending || detail.status === "CLOSED"} onClick={() => submit(`close-${detail.reference}`, () => closeIncident(detail.reference, detail.version))}>
                    Clôturer si les préconditions sont remplies
                  </button>
                </div>
              </section>
            </>
          ) : (
            <p className="coord-empty">Sélectionnez un incident.</p>
          )}
        </article>
      </div>
    </section>
  );
}
