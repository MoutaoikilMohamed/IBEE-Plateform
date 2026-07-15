import { useMemo, useState } from "react";
import {
  CaretRight, CheckCircle, Clock, Database, Flask, Pulse,
  ShieldCheck, SlidersHorizontal, WarningCircle,
} from "./phosphorShim";
import { Badge, PageHeader } from "./components/UI";

const DECISIONS = {
  accepted: {
    label: "Acceptée",
    technical: "ACCEPTED",
    tone: "ok",
    effect: "Measurement + projection HiveTwin",
    impact: "Twin mis à jour",
  },
  suspicious: {
    label: "Candidate",
    technical: "SUSPICIOUS",
    tone: "warn",
    effect: "ObservationCandidate créée",
    impact: "État fiable conservé",
  },
  rejected: {
    label: "Quarantaine",
    technical: "REJECTED",
    tone: "bad",
    effect: "IngestionQuarantine créée",
    impact: "Aucun impact Twin",
  },
};

const MEASUREMENT_FIELDS = [
  ["temperature_c", "Température", "°C"],
  ["humidity_pct", "Humidité", "%"],
  ["weight_kg", "Poids", "kg"],
  ["sound_level", "Son", "%"],
  ["battery_v", "Batterie", "V"],
  ["door_open", "Porte", ""],
  ["gps_lat", "Latitude", "°"],
  ["gps_lng", "Longitude", "°"],
];

const RULE_LABELS = {
  MEASUREMENT_VALUES_PRESENT: "Présence des valeurs",
  MEASUREMENT_FRESHNESS: "Fraîcheur de la mesure",
  MEASUREMENT_NOT_IN_FUTURE: "Horodatage futur",
  TEMPERATURE_PHYSICAL_RANGE: "Température physique",
  HUMIDITY_PHYSICAL_RANGE: "Humidité physique",
  SOUND_PHYSICAL_RANGE: "Niveau sonore physique",
  WEIGHT_PHYSICAL_RANGE: "Poids physique",
  BATTERY_PHYSICAL_RANGE: "Tension batterie",
  GPS_LATITUDE_RANGE: "Latitude GPS",
  GPS_LONGITUDE_RANGE: "Longitude GPS",
  MEASUREMENT_ORDER: "Ordre des mesures",
  TEMPERATURE_DELTA: "Variation de température",
  HUMIDITY_DELTA: "Variation d'humidité",
  WEIGHT_DELTA: "Variation de poids",
  HISTORY_AVAILABLE: "Historique fiable disponible",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(date);
}

function formatMetricValue(value, unit, field) {
  if (field === "door_open") return value ? "Ouverte" : "Fermée";
  return `${value} ${unit}`.trim();
}

function traceMeasurements(trace) {
  const command = trace.command_payload || {};
  return MEASUREMENT_FIELDS
    .filter(([field]) => command[field] !== null && command[field] !== undefined)
    .map(([field, label, unit]) => ({
      field,
      label,
      value: formatMetricValue(command[field], unit, field),
    }));
}

function ValidationKpi({ icon, label, value, sub, tone = "green" }) {
  return <div className="validation-kpi">
    <span className={`validation-kpi-icon ${tone}`}>{icon}</span>
    <span><small>{label}</small><strong>{value}</strong><em>{sub}</em></span>
  </div>;
}

function DecisionDetail({ trace, twin, go }) {
  if (!trace) {
    return <section className="panel validation-detail-empty">
      <ShieldCheck size={28}/><strong>Aucune décision dans cette période</strong>
      <span>Le détail apparaîtra après la première ValidationTrace.</span>
    </section>;
  }

  const decision = DECISIONS[trace.decision] || DECISIONS.rejected;
  const rules = trace.result_payload?.rule_results || [];
  const measurements = traceMeasurements(trace);
  const violations = rules.filter((rule) => rule.passed === false);

  return <section className="panel validation-detail">
    <div className="validation-detail-head">
      <div>
        <span className="section-kicker">DÉTAIL DE DÉCISION · TRACE #{trace.id}</span>
        <h2>{trace.hive_name || trace.device_eui || "Mesure IoT"}</h2>
        <p>{formatDate(trace.command_payload?.observed_at || trace.created_at)} · {trace.source} via {trace.ingestion_transport}</p>
      </div>
      <div className="validation-detail-status"><Badge tone={decision.tone}>{decision.label}</Badge><small>{decision.technical}</small></div>
    </div>

    <div className="validation-proof-grid">
      <div><small>VALEURS REÇUES</small><strong>{measurements.length || "—"}</strong><span>{measurements.map((item) => `${item.label} ${item.value}`).join(" · ") || "Aucune valeur"}</span></div>
      <div><small>RÈGLES EXÉCUTÉES</small><strong>{rules.length}</strong><span>{violations.length} violation(s)</span></div>
      <div><small>SCORE EXPLICATIF</small><strong>{Math.round((trace.score || 0) * 100)}/100</strong><span>Ruleset {trace.ruleset_version}</span></div>
      <div><small>EFFET PERSISTANT</small><strong>{decision.label}</strong><span>{decision.effect}</span></div>
      <div><small>IMPACT SUR LE TWIN</small><strong>{trace.decision === "accepted" ? "Oui" : "Non"}</strong><span>{decision.impact}</span></div>
      <div><small>ÉTAT TWIN COURANT</small><strong>{twin?.health_status?.toUpperCase() || "—"}</strong><span>{twin ? `Révision ${twin.revision} · ${twin.connectivity_status}` : "Twin indisponible"}</span></div>
    </div>

    <div className="validation-rule-evidence">
      <div className="panel-head"><span className="section-kicker">PREUVES DES RÈGLES</span><Badge tone="neutral">{trace.ruleset_version}</Badge></div>
      {rules.length === 0 && <div className="validation-empty-row">Aucune preuve de règle enregistrée.</div>}
      {rules.map((rule) => <div className="validation-rule-row" key={rule.code}>
        <span className={`validation-rule-state ${rule.passed ? "pass" : "fail"}`}>{rule.passed ? <CheckCircle size={17}/> : <WarningCircle size={17}/>}</span>
        <span><b>{RULE_LABELS[rule.code] || rule.code}</b><small>{rule.code} · {rule.severity}</small></span>
        <p>{rule.message}</p>
        <Badge tone={rule.passed ? "ok" : rule.severity === "error" ? "bad" : "warn"}>{rule.passed ? "PASS" : "VIOLATION"}</Badge>
      </div>)}
    </div>

    {trace.decision === "suspicious" && <div className="validation-review-link">
      <span><strong>Révision humaine requise</strong><small>La valeur candidate reste isolée du Twin fiable.</small></span>
      <button className="text-btn" onClick={() => go("suspicious")}>Examiner la candidate <CaretRight size={16}/></button>
    </div>}
  </section>;
}

export default function ValidationPage({ go, data }) {
  const summary = data?.validationSummary;
  const traces = useMemo(() => data?.traces || [], [data?.traces]);
  const [decisionFilter, setDecisionFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedTraceId, setSelectedTraceId] = useState(null);

  const sources = useMemo(() => [...new Set(traces.map((trace) => trace.source).filter(Boolean))].sort(), [traces]);
  const filteredTraces = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return traces.filter((trace) => {
      const matchesDecision = decisionFilter === "all" || trace.decision === decisionFilter;
      const matchesSource = sourceFilter === "all" || trace.source === sourceFilter;
      const searchable = `${trace.id} ${trace.device_eui || ""} ${trace.hive_name || ""} ${trace.command_payload?.source_event_id || ""}`.toLowerCase();
      return matchesDecision && matchesSource && (!normalized || searchable.includes(normalized));
    });
  }, [decisionFilter, query, sourceFilter, traces]);

  const selectedTrace = filteredTraces.find((trace) => trace.id === selectedTraceId) || filteredTraces[0] || null;
  const selectedTwin = data?.twins?.find((twin) => twin.hive_id === selectedTrace?.hive_id) || null;
  const maxViolations = Math.max(1, ...(summary?.rule_violations || []).map((rule) => rule.violations));

  return <>
    <PageHeader
      eyebrow="PILIER 2 — QUALITÉ DES DONNÉES"
      title="Centre de validation"
      subtitle="Les mesures acceptées alimentent le Twin ; les candidates et quarantaines restent isolées."
      actions={<button className="btn primary" onClick={() => go("lab")}><Flask/> Tester une mesure</button>}
    />

    <div className="validation-kpi-grid">
      <ValidationKpi icon={<Database size={20}/>} label="Mesures évaluées" value={summary?.evaluated ?? "—"} sub="24 dernières heures" tone="blue"/>
      <ValidationKpi icon={<ShieldCheck size={20}/>} label="Taux d'acceptation métier" value={summary?.acceptance_rate === null || summary?.acceptance_rate === undefined ? "—" : `${summary.acceptance_rate} %`} sub="Doublons exclus"/>
      <ValidationKpi icon={<CheckCircle size={20}/>} label="Acceptées" value={summary?.accepted ?? "—"} sub="Projetables vers le Twin"/>
      <ValidationKpi icon={<WarningCircle size={20}/>} label="Candidates / quarantaines" value={summary ? `${summary.suspicious} / ${summary.rejected}` : "—"} sub="Décisions isolées" tone="orange"/>
      <ValidationKpi icon={<Pulse size={20}/>} label="Twin protégé" value={summary?.twin_protected ?? "—"} sub="Mesures non projetées" tone="purple"/>
      <ValidationKpi icon={<Clock size={20}/>} label="Latence moyenne pipeline" value={summary?.average_processing_latency_ms === null || summary?.average_processing_latency_ms === undefined ? "—" : `${summary.average_processing_latency_ms} ms`} sub="Réception à la persistance" tone="navy"/>
    </div>

    <section className="validation-filters" aria-label="Filtres des décisions">
      <div className="validation-filter-group"><SlidersHorizontal size={17}/><span>Décision</span>{[
        ["all", "Toutes"], ["accepted", "Acceptées"], ["suspicious", "Candidates"], ["rejected", "Quarantaines"],
      ].map(([value, label]) => <button className={decisionFilter === value ? "active" : ""} onClick={() => setDecisionFilter(value)} key={value}>{label}</button>)}</div>
      <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} aria-label="Filtrer par source">
        <option value="all">Toutes les sources</option>
        {sources.map((source) => <option value={source} key={source}>{source}</option>)}
      </select>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Trace, deviceEUI, ruche, event ID" aria-label="Rechercher une décision"/>
      <Badge tone="neutral">Fenêtre 24 h</Badge>
    </section>

    <div className="validation-main-grid">
      <section className="panel validation-decisions">
        <div className="panel-head"><div><span className="section-kicker">DÉCISIONS RÉCENTES</span><Badge tone="neutral">Dernier chargement</Badge></div><span className="muted-count">{filteredTraces.length} trace(s)</span></div>
        <div className="table-wrap"><table><thead><tr><th>Trace / mesure</th><th>Source et transport</th><th>Horodatage</th><th>Décision opérateur</th><th>Effet persistant</th><th>Latence</th><th/></tr></thead><tbody>
          {filteredTraces.length === 0 && <tr><td colSpan="7" className="validation-empty-row">Aucune ValidationTrace pour ces filtres.</td></tr>}
          {filteredTraces.map((trace) => {
            const decision = DECISIONS[trace.decision] || DECISIONS.rejected;
            const values = traceMeasurements(trace);
            return <tr className={selectedTrace?.id === trace.id ? "selected" : ""} key={trace.id}>
              <td><div className="validation-trace-cell"><span>#{trace.id}</span><div><b>{values.map((item) => item.value).join(" · ") || "Commande sans aperçu"}</b><small>{trace.device_eui || trace.hive_name || "Device inconnu"}</small></div></div></td>
              <td><b>{trace.source}</b><small className="cell-sub">via {trace.ingestion_transport}</small></td>
              <td>{formatDate(trace.command_payload?.observed_at || trace.created_at)}</td>
              <td><Badge tone={decision.tone}>{decision.label}</Badge><small className="cell-sub">Moteur : {decision.technical}</small></td>
              <td>{decision.effect}<small className="cell-sub">{decision.impact}</small></td>
              <td>{trace.processing_latency_ms === null || trace.processing_latency_ms === undefined ? "—" : `${trace.processing_latency_ms.toFixed(1)} ms`}</td>
              <td><button className="icon-btn validation-open" title="Ouvrir le détail" onClick={() => setSelectedTraceId(trace.id)}><CaretRight size={16}/></button></td>
            </tr>;
          })}
        </tbody></table></div>
      </section>

      <section className="panel validation-violations">
        <div className="panel-head"><span className="section-kicker">RÈGLES AYANT PRODUIT UNE ANOMALIE</span><Badge tone="neutral">24 h</Badge></div>
        {(summary?.rule_violations || []).length === 0 && <div className="validation-no-violations"><CheckCircle size={24}/><strong>Aucune violation enregistrée</strong><span>Les compteurs apparaîtront avec les traces réelles.</span></div>}
        {(summary?.rule_violations || []).slice(0, 6).map((rule) => <div className="validation-violation" key={rule.code}>
          <div><span><b>{RULE_LABELS[rule.code] || rule.code}</b><small>{rule.category} · {rule.severity}</small></span><strong>{rule.violations}</strong></div>
          <i><b style={{ width: `${rule.violations / maxViolations * 100}%` }}/></i>
          <small>{rule.evaluated} exécution(s) · {rule.suspicious_decisions} candidate(s) · {rule.rejected_decisions} rejet(s)</small>
        </div>)}
        <button className="btn full secondary" onClick={() => go("rules")}>Consulter le catalogue des règles</button>
      </section>
    </div>

    <DecisionDetail trace={selectedTrace} twin={selectedTwin} go={go}/>
  </>;
}
