"use client";

import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle,
  Clock,
  Info,
  ShieldCheck,
  WarningCircle,
  X,
} from "./phosphorShim";
import { Badge, PageHeader, SensorIcon } from "./components/UI";
import { reviewTechnicianCandidate } from "../../api/technician";

const METRICS = [
  ["temperature_c", "TEMP", "Température", "°C"],
  ["humidity_pct", "HUM", "Humidité", "%"],
  ["weight_kg", "WEIGHT", "Poids", "kg"],
  ["battery_v", "BAT", "Batterie", "V"],
  ["sound_level", "SOUND", "Niveau sonore", "%"],
  ["door_open", "DOOR", "Porte", ""],
  ["rssi", "RSSI", "Signal RSSI", "dBm"],
  ["snr", "SNR", "Rapport signal/bruit", "dB"],
];

const REASONS = {
  confirm: [
    ["intervention_verified", "Intervention sur la ruche vérifiée"],
    ["sensor_verified", "Capteur contrôlé et fonctionnel"],
    ["context_consistent", "Mesure cohérente avec le contexte terrain"],
    ["other", "Autre motif"],
  ],
  quarantine: [
    ["sensor_fault", "Défaillance du capteur confirmée"],
    ["data_inconsistent", "Donnée incohérente après vérification"],
    ["context_unverified", "Contexte impossible à vérifier"],
    ["other", "Autre motif"],
  ],
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function presentMetrics(payload = {}) {
  return METRICS.filter(([name]) => payload[name] !== null && payload[name] !== undefined)
    .map(([name, prefix, label, unit]) => ({
      name,
      prefix,
      label,
      unit,
      value: payload[name],
    }));
}

function valueWithUnit(value, unit) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Ouverte" : "Fermée";
  return `${value}${unit ? ` ${unit}` : ""}`;
}

function candidateView(candidate, twins) {
  const metrics = presentMetrics(candidate.command_payload);
  const primary = metrics[0] || {
    name: "unknown",
    prefix: "SENSOR",
    label: "Mesure",
    unit: "",
    value: null,
  };
  const twin = twins.find((item) => item.hive_id === candidate.hive_id) || null;
  const twinMetric = twin?.metrics?.find((item) => item.name === primary.name) || null;
  const failedRules = (candidate.validation_payload?.rule_results || [])
    .filter((rule) => !rule.passed);
  const deviceSuffix = candidate.device_eui?.slice(-4).toUpperCase() || candidate.id;
  const delta = typeof primary.value === "number" && typeof twinMetric?.value === "number"
    ? primary.value - twinMetric.value
    : null;
  const commandMetricNames = new Set(metrics.map((metric) => metric.name));
  const newerFields = (twin?.metrics || [])
    .filter((metric) => commandMetricNames.has(metric.name))
    .filter((metric) => new Date(candidate.observed_at) > new Date(metric.observed_at))
    .map((metric) => metric.name);
  const missingFields = metrics
    .filter((metric) => !(twin?.metrics || []).some((current) => current.name === metric.name))
    .map((metric) => metric.name);

  return {
    ...candidate,
    metrics,
    primary,
    twin,
    twinMetric,
    failedRules,
    sensorId: `${primary.prefix}-${deviceSuffix}`,
    delta,
    projectedFieldsPreview: [...new Set([...newerFields, ...missingFields])],
  };
}

function DecisionDialog({ candidate, action, processing, onCancel, onSubmit }) {
  const options = REASONS[action];
  const [reasonCode, setReasonCode] = useState(options[0][0]);
  const [note, setNote] = useState("");
  const needsNote = reasonCode === "other";
  const isConfirm = action === "confirm";

  return <div className="review-modal-backdrop" role="presentation" onMouseDown={onCancel}>
    <section
      className="review-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-dialog-title"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button className="icon-btn review-modal-close" onClick={onCancel} aria-label="Fermer"><X size={18}/></button>
      <span className={`review-dialog-icon ${isConfirm ? "confirm" : "reject"}`}>
        {isConfirm ? <Check size={22}/> : <X size={22}/>}
      </span>
      <h2 id="review-dialog-title">{isConfirm ? "Confirmer cette mesure" : "Rejeter cette mesure"}</h2>
      <p>
        {isConfirm
          ? "La mesure sera ajoutée à l’historique fiable. Seules les métriques plus récentes que le Twin courant seront projetées."
          : "La candidate sera clôturée et conservée en quarantaine. Le Twin restera inchangé."}
      </p>
      <div className="review-modal-target">
        <SensorIcon sensor={candidate.sensorId}/>
        <span><strong>{candidate.sensorId} · {candidate.hive_name}</strong><small>{valueWithUnit(candidate.primary.value, candidate.primary.unit)}</small></span>
      </div>
      <label className="review-field">
        <span>Motif de la décision</span>
        <select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
          {options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      <label className="review-field">
        <span>Note technique {needsNote ? "(obligatoire)" : "(facultative)"}</span>
        <textarea
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Résultat du contrôle terrain, référence d’intervention…"
        />
      </label>
      <div className="review-modal-actions">
        <button className="btn secondary" onClick={onCancel} disabled={processing}>Annuler</button>
        <button
          className={`btn ${isConfirm ? "review-confirm-btn" : "review-reject-btn"}`}
          disabled={processing || (needsNote && !note.trim())}
          onClick={() => onSubmit({ action, reason_code: reasonCode, note: note.trim() || null })}
        >
          {processing ? "Enregistrement…" : isConfirm ? "Confirmer la mesure" : "Envoyer en quarantaine"}
        </button>
      </div>
    </section>
  </div>;
}

export default function SuspiciousPage({ data }) {
  const candidates = useMemo(
    () => (data?.candidates || []).map((candidate) => candidateView(candidate, data?.twins || [])),
    [data?.candidates, data?.twins],
  );
  const [selectedId, setSelectedId] = useState(null);
  const [dialogAction, setDialogAction] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState(null);
  const selected = candidates.find((candidate) => candidate.id === selectedId) || candidates[0] || null;

  const submitDecision = async (decision) => {
    if (!selected) return;
    setProcessing(true);
    setError("");
    try {
      const result = await reviewTechnicianCandidate(selected.id, decision);
      setOutcome({ ...result, sensorId: selected.sensorId, action: decision.action });
      setDialogAction(null);
      setSelectedId(null);
      await data.refresh?.();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "La décision n’a pas pu être enregistrée.");
    } finally {
      setProcessing(false);
    }
  };

  return <>
    <PageHeader
      eyebrow="OBSERVATION CANDIDATE"
      title="Mesures suspectes"
      subtitle="Une décision humaine explicite est requise avant toute entrée dans l’historique fiable."
    />

    {outcome && <div className={`review-outcome ${outcome.action === "confirm" ? "success" : "neutral"}`}>
      <CheckCircle size={20}/>
      <div>
        <strong>Décision enregistrée pour {outcome.sensorId}</strong>
        <span>{outcome.projection_status === "twin_updated"
          ? `Twin mis à jour : ${outcome.projected_fields.join(", ")}.`
          : outcome.projection_status === "historical_only"
            ? "Mesure historisée; le Twin était déjà plus récent et reste inchangé."
            : "Candidate placée en quarantaine; le Twin reste inchangé."}</span>
      </div>
      <button className="icon-btn" aria-label="Fermer le message" onClick={() => setOutcome(null)}><X size={16}/></button>
    </div>}

    {error && <div className="review-outcome error"><WarningCircle size={20}/><span>{error}</span></div>}

    <div className="review-layout">
      <section className="panel review-list">
        <div className="panel-head">
          <div><span className="section-kicker">CANDIDATES À TRAITER</span><span className="muted-count">{candidates.length} en attente</span></div>
        </div>
        {candidates.length === 0 ? <div className="empty-state small">
          <CheckCircle size={34}/>
          <h3>Aucune mesure en attente</h3>
          <p>La file de revue est à jour. Aucune donnée d’exemple n’est injectée dans cette vue.</p>
        </div> : <div className="candidate-list">
          {candidates.map((candidate) => {
            const firstRule = candidate.failedRules[0];
            return <button
              className={`candidate-row ${selected?.id === candidate.id ? "selected" : ""}`}
              key={candidate.id}
              onClick={() => setSelectedId(candidate.id)}
            >
              <SensorIcon sensor={candidate.sensorId}/>
              <span className="candidate-main">
                <strong>{candidate.sensorId} · {candidate.hive_name}</strong>
                <small>{firstRule?.message || "Décision SUSPICIOUS à examiner"}</small>
              </span>
              <strong className="candidate-value">{valueWithUnit(candidate.primary.value, candidate.primary.unit)}</strong>
              <time>{formatDate(candidate.observed_at)}</time>
              <Badge tone="warn">À examiner</Badge>
            </button>;
          })}
        </div>}
      </section>

      <aside className="panel review-inspector">
        {!selected ? <div className="empty-state small">
          <ShieldCheck size={34}/><h3>File de revue vide</h3><p>Le détail d’une candidate apparaîtra ici.</p>
        </div> : <>
          <div className="review-inspector-head">
            <SensorIcon sensor={selected.sensorId}/>
            <span><small>CANDIDATE SÉLECTIONNÉE</small><h2>{selected.sensorId}</h2><p>{selected.hive_name} · {selected.device_eui}</p></span>
            <Badge tone="warn">SUSPICIOUS</Badge>
          </div>

          <div className="review-comparison">
            <span><small>Valeur Twin fiable</small><strong>{valueWithUnit(selected.twinMetric?.value, selected.primary.unit)}</strong><em>{formatDate(selected.twinMetric?.observed_at)}</em></span>
            <span><small>Valeur candidate</small><strong>{valueWithUnit(selected.primary.value, selected.primary.unit)}</strong><em>{formatDate(selected.observed_at)}</em></span>
            <span><small>Écart</small><strong className="orange-text">{selected.delta === null ? "—" : `${selected.delta > 0 ? "+" : ""}${selected.delta.toFixed(2)} ${selected.primary.unit}`}</strong><em>Sur la métrique affichée</em></span>
          </div>

          <div className="review-section">
            <span className="section-kicker">RÈGLES DÉCLENCHÉES</span>
            {selected.failedRules.length === 0 ? <p className="review-muted">Aucun détail de règle disponible dans la trace.</p> : selected.failedRules.map((rule) => <div className="failed-rule" key={rule.code}>
              <WarningCircle size={17}/>
              <span><strong>{rule.code}</strong><small>{rule.message}</small></span>
              <Badge tone={rule.severity === "error" ? "bad" : "warn"}>{rule.severity}</Badge>
            </div>)}
          </div>

          <div className="review-section review-context">
            <span className="section-kicker">CONTEXTE DE PREUVE</span>
            <dl>
              <div><dt>Source</dt><dd>{selected.command_payload?.source || "—"}</dd></div>
              <div><dt>Score</dt><dd>{Math.round((selected.validation_payload?.score || 0) * 100)}/100</dd></div>
              <div><dt>Ruleset</dt><dd>{selected.validation_payload?.ruleset_version || "—"}</dd></div>
              <div><dt>Révision Twin</dt><dd>{selected.twin?.revision ?? "—"}</dd></div>
            </dl>
          </div>

          <div className={`projection-preview ${selected.projectedFieldsPreview.length ? "update" : "history"}`}>
            {selected.projectedFieldsPreview.length ? <Info size={18}/> : <Clock size={18}/>}<span>
              <strong>{selected.projectedFieldsPreview.length ? "Projection possible" : "Historisation uniquement prévue"}</strong>
              <small>{selected.projectedFieldsPreview.length
                ? "Le backend comparera l’horodatage de chaque métrique au moment de la décision."
                : "Les métriques du Twin sont aussi récentes ou plus récentes que cette candidate."}</small>
            </span>
          </div>

          <div className="review-actions">
            <button className="btn review-reject-btn" onClick={() => setDialogAction("quarantine")}><X size={17}/> Rejeter</button>
            <button className="btn review-confirm-btn" onClick={() => setDialogAction("confirm")}><Check size={17}/> Confirmer la mesure</button>
          </div>
        </>}
      </aside>
    </div>

    {selected && dialogAction && <DecisionDialog
      key={`${selected.id}-${dialogAction}`}
      candidate={selected}
      action={dialogAction}
      processing={processing}
      onCancel={() => !processing && setDialogAction(null)}
      onSubmit={submitDecision}
    />}
  </>;
}
