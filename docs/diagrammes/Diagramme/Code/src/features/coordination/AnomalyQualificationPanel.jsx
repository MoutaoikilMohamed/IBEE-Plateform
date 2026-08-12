import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Plus, Search, XCircle } from "lucide-react";
import {
  createIncident,
  markAnomalyFalsePositive,
  qualifyAnomaly,
} from "../../api/incidentCoordination";

function severityTone(value) {
  const severity = String(value || "").toUpperCase();
  if (severity === "CRITICAL") return "critical";
  if (severity === "WARNING") return "warning";
  if (severity === "DEGRADED") return "degraded";
  return "neutral";
}

export default function AnomalyQualificationPanel({ anomalies, pending, run, onIncidentCreated }) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [selectedCode, setSelectedCode] = useState(null);
  const [note, setNote] = useState("");
  const [incidentTitle, setIncidentTitle] = useState("");

  const visible = useMemo(() => anomalies.filter((item) => {
    const matchesSeverity = severity === "ALL" || String(item.severity || "").toUpperCase() === severity;
    const haystack = [item.hive_name, item.reason_code, item.signal_type].filter(Boolean).join(" ").toLowerCase();
    const matchesQuery = !query.trim() || haystack.includes(query.trim().toLowerCase());
    return matchesSeverity && matchesQuery;
  }), [anomalies, query, severity]);

  const selected = visible.find((item) => item.code === selectedCode) || visible[0] || null;
  const detectedCount = visible.filter((item) => item.status === "DETECTED").length;
  const qualifiedCount = visible.filter((item) => item.status === "QUALIFIED").length;

  const submit = async (label, action) => {
    try {
      await run(label, action);
      setNote("");
    } catch {
      // error already surfaced by parent page
    }
  };

  return (
    <section className="coord-panel coord-panel-refined">
      <header className="coord-panel-head">
        <div>
          <span className="coord-kicker">QUALIFICATION DES ANOMALIES</span>
          <h2>Boîte d’analyse opérationnelle</h2>
          <p>Analysez l’anomalie, justifiez la décision et décidez si un incident doit être ouvert.</p>
        </div>
        <div className="coord-panel-pills">
          <span>{visible.length} visibles</span>
          <span>{detectedCount} à qualifier</span>
          <span>{qualifiedCount} prêtes à convertir</span>
        </div>
      </header>

      <div className="coord-toolbar coord-toolbar-refined">
        <label className="coord-search">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, signal ou motif" />
        </label>
        <div className="coord-segments">
          {["ALL", "CRITICAL", "WARNING", "DEGRADED"].map((item) => (
            <button
              type="button"
              key={item}
              className={severity === item ? "active" : ""}
              onClick={() => setSeverity(item)}
            >
              {item === "ALL" ? "Toutes" : item}
            </button>
          ))}
        </div>
      </div>

      <div className="coord-anomaly-layout coord-layout-refined">
        <div className="coord-list" role="list">
          {visible.map((anomaly) => (
            <button
              type="button"
              role="listitem"
              key={anomaly.code}
              className={selected?.code === anomaly.code ? "selected" : ""}
              onClick={() => {
                setSelectedCode(anomaly.code);
                setNote("");
              }}
            >
              <span className={`coord-severity ${severityTone(anomaly.severity)}`}>
                <CircleAlert size={16} />
              </span>
              <span>
                <b>{anomaly.hive_name}</b>
                <small>{anomaly.signal_type?.replaceAll("_", " ") || "État global"} · {anomaly.reason_code}</small>
              </span>
              <em>{anomaly.status}</em>
            </button>
          ))}
          {!visible.length && <p className="coord-empty">Aucune anomalie ne correspond aux filtres.</p>}
        </div>

        <aside className="coord-detail coord-detail-refined">
          {selected ? (
            <>
              <div className="coord-detail-title">
                <div>
                  <span className={`coord-status ${severityTone(selected.severity)}`}>{selected.severity}</span>
                  <h3>{selected.hive_name}</h3>
                  <small>Code {selected.code}</small>
                </div>
                <span className="coord-status neutral">{selected.status}</span>
              </div>

              <dl className="coord-facts coord-facts-refined">
                <div>
                  <dt>Signal concerné</dt>
                  <dd>{selected.signal_type?.replaceAll("_", " ") || "État global"}</dd>
                </div>
                <div>
                  <dt>Valeur observée</dt>
                  <dd>{String(selected.observed_value ?? "—")}</dd>
                </div>
                <div>
                  <dt>Politique</dt>
                  <dd>{selected.policy_version || "—"}</dd>
                </div>
                <div>
                  <dt>Motif</dt>
                  <dd>{selected.reason_code || "—"}</dd>
                </div>
              </dl>

              {selected.status === "DETECTED" && (
                <div className="coord-focus-card">
                  <h4>Décision de qualification</h4>
                  <p>Ajoutez une justification claire avant de qualifier l’anomalie ou de la classer comme faux positif.</p>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Justifier la qualification ou le faux positif…"
                  />
                  <div className="coord-actions">
                    <button
                      type="button"
                      disabled={!note.trim() || pending}
                      onClick={() => submit(`qualify-${selected.code}`, () => qualifyAnomaly(selected.code, note))}
                    >
                      <CheckCircle2 size={16} />
                      Qualifier
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={!note.trim() || pending}
                      onClick={() => submit(`false-${selected.code}`, () => markAnomalyFalsePositive(selected.code, note))}
                    >
                      <XCircle size={16} />
                      Faux positif
                    </button>
                  </div>
                </div>
              )}

              {selected.status === "QUALIFIED" && (
                <div className="coord-focus-card accent-success">
                  <h4>Transformer en incident</h4>
                  <p>Cette anomalie est qualifiée. Vous pouvez maintenant ouvrir un incident formel.</p>
                  <label>
                    Intitulé de l’incident
                    <input
                      value={incidentTitle}
                      onChange={(event) => setIncidentTitle(event.target.value)}
                      placeholder="Ex. Contrôler l’alimentation"
                    />
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={!incidentTitle.trim() || pending}
                    onClick={() => submit(`incident-${selected.code}`, async () => {
                      const incident = await createIncident(selected.code, {
                        title: incidentTitle,
                        priority: selected.severity === "CRITICAL" ? "CRITICAL" : "HIGH",
                      });
                      onIncidentCreated?.(incident.reference);
                    })}
                  >
                    <Plus size={16} />
                    Créer l’incident
                  </button>
                </div>
              )}

              {selected.status === "FALSE_POSITIVE" && (
                <div className="coord-readonly">Motif enregistré : {selected.false_positive_reason}</div>
              )}

              {selected.status === "INCIDENT_CREATED" && (
                <div className="coord-readonly">Cette anomalie est déjà rattachée à un incident en cours de suivi.</div>
              )}
            </>
          ) : (
            <p className="coord-empty">Sélectionnez une anomalie pour afficher le contexte et agir.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
