import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Plus, Search, XCircle } from "lucide-react";
import { createIncident, markAnomalyFalsePositive, qualifyAnomaly } from "../../api/incidentCoordination";

const severityTone = (value) => String(value).toLowerCase();

export default function AnomalyQualificationPanel({ anomalies, pending, run, onIncidentCreated }) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [selectedCode, setSelectedCode] = useState(null);
  const [note, setNote] = useState("");
  const [incidentTitle, setIncidentTitle] = useState("");
  const selected = anomalies.find((anomaly) => anomaly.code === selectedCode) || anomalies[0];
  const visible = useMemo(() => anomalies.filter((anomaly) => {
    const matchSeverity = severity === "ALL" || anomaly.severity === severity;
    const haystack = `${anomaly.code} ${anomaly.hive_name} ${anomaly.signal_type} ${anomaly.reason_code}`.toLowerCase();
    return matchSeverity && haystack.includes(query.toLowerCase().trim());
  }), [anomalies, query, severity]);
  const submit = async (label, action) => {
    try { await run(label, action); setNote(""); setIncidentTitle(""); }
    catch { /* Hook exposes the error message. */ }
  };

  return <section className="coord-panel anomaly-panel">
    <header className="coord-panel-head"><div><span className="coord-kicker">QUALIFICATION DES ANOMALIES</span><h2>Boîte d'analyse opérationnelle</h2><p>Une anomalie ne devient un incident qu'après une qualification humaine.</p></div><span className="coord-count">{anomalies.length}</span></header>
    <div className="coord-toolbar"><label className="coord-search"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ruche, signal ou motif"/></label><div className="coord-segments">{["ALL", "CRITICAL", "WARNING", "DEGRADED"].map((item) => <button type="button" key={item} className={severity === item ? "active" : ""} onClick={() => setSeverity(item)}>{item === "ALL" ? "Toutes" : item}</button>)}</div></div>
    <div className="coord-anomaly-layout"><div className="coord-list" role="list">{visible.map((anomaly) => <button type="button" role="listitem" key={anomaly.code} className={selected?.code === anomaly.code ? "selected" : ""} onClick={() => { setSelectedCode(anomaly.code); setNote(""); }}><span className={`coord-severity ${severityTone(anomaly.severity)}`}><CircleAlert size={16}/></span><span><b>{anomaly.hive_name}</b><small>{anomaly.signal_type?.replaceAll("_", " ") || "État global"} · {anomaly.reason_code}</small></span><em>{anomaly.status}</em></button>)}{!visible.length && <p className="coord-empty">Aucune anomalie ne correspond aux filtres.</p>}</div>
      <aside className="coord-detail">{selected ? <><div className="coord-detail-title"><span className={`coord-status ${severityTone(selected.severity)}`}>{selected.severity}</span><div><small>{selected.code}</small><h3>{selected.hive_name}</h3></div></div><dl className="coord-facts"><div><dt>Signal</dt><dd>{selected.signal_type?.replaceAll("_", " ") || "État global"}</dd></div><div><dt>Valeur</dt><dd>{String(selected.observed_value ?? "—")}</dd></div><div><dt>Politique</dt><dd>{selected.policy_version || "—"}</dd></div><div><dt>Statut</dt><dd>{selected.status}</dd></div></dl>{selected.status === "DETECTED" && <><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Justifier la qualification ou le faux positif…"/><div className="coord-actions"><button type="button" disabled={!note.trim() || pending} onClick={() => submit(`qualify-${selected.code}`, () => qualifyAnomaly(selected.code, note))}><CheckCircle2 size={16}/> Qualifier</button><button type="button" className="danger" disabled={!note.trim() || pending} onClick={() => submit(`false-${selected.code}`, () => markAnomalyFalsePositive(selected.code, note))}><XCircle size={16}/> Faux positif</button></div></>}{selected.status === "QUALIFIED" && <div className="coord-create-incident"><label>Intitulé de l'incident<input value={incidentTitle} onChange={(event) => setIncidentTitle(event.target.value)} placeholder="Ex. Contrôler l'alimentation"/></label><button type="button" className="primary" disabled={!incidentTitle.trim() || pending} onClick={() => submit(`incident-${selected.code}`, async () => { const incident = await createIncident(selected.code, { title: incidentTitle, priority: selected.severity === "CRITICAL" ? "CRITICAL" : "HIGH" }); onIncidentCreated?.(incident.reference); })}><Plus size={16}/> Créer l'incident</button></div>}{selected.status === "FALSE_POSITIVE" && <p className="coord-readonly">Motif enregistré : {selected.false_positive_reason}</p>}{selected.status === "INCIDENT_CREATED" && <p className="coord-readonly">Cette anomalie est déjà suivie dans un incident.</p>}</> : <p className="coord-empty">Sélectionnez une anomalie pour voir son contexte.</p>}</aside></div>
  </section>;
}
