"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Flask,
  Info,
  Play,
  ShieldCheck,
  WarningCircle,
  X,
} from "./phosphorShim";
import { Badge, PageHeader } from "./components/UI";
import { simulateTechnicianTwin } from "../../api/technician";

const SCENARIOS = [
  ["normal", "État normal"],
  ["temperature_high", "Température élevée"],
  ["humidity_high", "Humidité élevée"],
  ["weight_drop", "Perte brutale de poids"],
  ["out_of_order", "Mesure désordonnée"],
  ["physical_invalid", "Valeur physiquement invalide"],
  ["battery_low", "Batterie faible"],
  ["custom", "Personnalisé"],
];

const FIELDS = {
  temperature_c: { label: "Température", unit: "°C", min: -60, max: 120, step: 0.1 },
  humidity_pct: { label: "Humidité", unit: "%", min: 0, max: 150, step: 0.1 },
  weight_kg: { label: "Poids", unit: "kg", min: 0, max: 200, step: 0.1 },
  battery_v: { label: "Batterie", unit: "V", min: 0, max: 6, step: 0.1 },
  sound_level: { label: "Niveau sonore", unit: "%", min: 0, max: 120, step: 1 },
};

const METRIC_LABELS = Object.fromEntries(
  Object.entries(FIELDS).map(([name, config]) => [name, config.label]),
);

function metricMap(twin) {
  return Object.fromEntries((twin?.metrics || []).map((metric) => [metric.name, metric.value]));
}

function baselineValue(metrics, name, fallback) {
  return metrics[name] ?? fallback;
}

function presetFor(scenario, twin) {
  const metrics = metricMap(twin);
  const base = {
    temperature_c: baselineValue(metrics, "temperature_c", 30),
    humidity_pct: baselineValue(metrics, "humidity_pct", 60),
    weight_kg: baselineValue(metrics, "weight_kg", 60),
    battery_v: baselineValue(metrics, "battery_v", 3.9),
    sound_level: baselineValue(metrics, "sound_level", 25),
    door_open: Boolean(metrics.door_open),
  };
  const presets = {
    normal: { elapsed: 5, values: { temperature_c: base.temperature_c, humidity_pct: base.humidity_pct, weight_kg: base.weight_kg } },
    temperature_high: { elapsed: 5, values: { temperature_c: 42, humidity_pct: base.humidity_pct } },
    humidity_high: { elapsed: 5, values: { temperature_c: base.temperature_c, humidity_pct: 85 } },
    weight_drop: { elapsed: 2, values: { weight_kg: Math.max(0, Number((base.weight_kg - 55).toFixed(1))) } },
    out_of_order: { elapsed: -5, values: { temperature_c: base.temperature_c, humidity_pct: base.humidity_pct } },
    physical_invalid: { elapsed: 5, values: { humidity_pct: 140 } },
    battery_low: { elapsed: 5, values: { battery_v: 2.8 } },
    custom: { elapsed: 5, values: base },
  };
  return { hiveId: twin?.hive_id, scenario, ...presets[scenario] };
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatValue(value, unit = "") {
  if (value === null || value === undefined) return "—";
  if (unit === "boolean") return value ? "Ouverte" : "Fermée";
  return `${value}${unit ? ` ${unit}` : ""}`;
}

function decisionTone(decision) {
  if (decision === "accepted") return "ok";
  if (decision === "suspicious") return "warn";
  return "bad";
}

function effectLabel(effect) {
  return {
    TWIN_WOULD_BE_UPDATED: "Le Twin serait mis à jour",
    CANDIDATE_WOULD_BE_CREATED: "Une candidate serait créée",
    QUARANTINE_WOULD_BE_CREATED: "La mesure serait mise en quarantaine",
  }[effect] || effect;
}

function familyLabel(family) {
  return { quality: "Qualité", physical: "Plages physiques", temporal: "Cohérence temporelle" }[family] || family;
}

export default function SimulationPage({ go, data, selectedHiveId }) {
  const twins = data?.twins || [];
  const twin = twins.find((item) => item.hive_id === selectedHiveId) || twins[0] || null;
  const [editor, setEditor] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = editor?.hiveId === twin?.hive_id ? editor : presetFor("normal", twin);

  const chooseScenario = (scenario) => {
    setEditor(presetFor(scenario, twin));
    setResult(null);
    setError("");
  };
  const updateValue = (name, value) => {
    setEditor({ ...current, scenario: "custom", values: { ...current.values, [name]: value } });
    setResult(null);
  };
  const updateElapsed = (value) => {
    setEditor({ ...current, scenario: "custom", elapsed: value });
    setResult(null);
  };
  const evaluate = async () => {
    if (!twin) return;
    setLoading(true);
    setError("");
    try {
      setResult(await simulateTechnicianTwin(twin.hive_id, {
        scenario: current.scenario,
        elapsed_minutes: current.elapsed,
        values: current.values,
      }));
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Le scénario n’a pas pu être évalué.");
    } finally {
      setLoading(false);
    }
  };

  return <>
    <PageHeader
      eyebrow="SIMULATEUR MÉTIER DU HIVETWIN"
      title="Explorer un scénario de ruche"
      subtitle="Évaluez une situation dans le contexte fiable du Twin, sans écriture ni publication."
      actions={<button className="btn secondary" onClick={() => go("twin")}><ArrowLeft size={17}/> Retour au jumeau</button>}
    />

    <div className="simulation-banner">
      <Flask size={20}/>
      <span><strong>Sandbox en lecture seule</strong> Le moteur réel est exécuté; aucune mesure, candidate, quarantaine ou TwinEvent n’est créé.</span>
      <Badge tone="warn">AUCUNE PERSISTANCE</Badge>
    </div>

    {!twin ? <section className="panel empty-state small">
      <WarningCircle size={34}/><h3>Aucun HiveTwin disponible</h3><p>Une ruche équipée et son état fiable sont nécessaires pour construire le scénario.</p>
    </section> : <>
      <section className="sim-baseline-strip">
        <div className="sim-baseline-identity"><small>ÉTAT FIABLE ACTUEL</small><strong>{twin.hive_name}</strong><span>Révision {twin.revision} · {twin.connectivity_status}</span></div>
        {(twin.metrics || []).slice(0, 5).map((metric) => <div className="sim-baseline-metric" key={metric.name}>
          <small>{METRIC_LABELS[metric.name] || metric.name}</small>
          <strong>{formatValue(metric.value, metric.unit)}</strong>
          <span>{formatDate(metric.observed_at)}</span>
        </div>)}
        <div className="sim-baseline-health"><small>SANTÉ</small><Badge tone={twin.health_status === "normal" ? "ok" : twin.health_status === "degraded" ? "warn" : "bad"}>{twin.health_status}</Badge></div>
      </section>

      <div className="twin-sim-layout">
        <section className="panel sim-scenario-editor">
          <div className="panel-head"><span className="section-kicker">SCÉNARIO</span><Badge tone="neutral">{SCENARIOS.find(([id]) => id === current.scenario)?.[1]}</Badge></div>
          <label className="sim-select-field">
            <span>Situation à explorer</span>
            <select value={current.scenario} onChange={(event) => chooseScenario(event.target.value)}>
              {SCENARIOS.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
            </select>
          </label>
          <label className="sim-time-field">
            <span><Clock size={16}/><b>Temps après la dernière mesure fiable</b></span>
            <div><input type="number" min="-1440" max="10080" value={current.elapsed} onChange={(event) => updateElapsed(Number(event.target.value))}/><span>minutes</span></div>
            <small>Une valeur négative simule une mesure reçue dans le désordre.</small>
          </label>

          <div className="sim-control-list">
            {Object.entries(current.values).filter(([name]) => name !== "door_open").map(([name, value]) => {
              const config = FIELDS[name];
              if (!config) return null;
              return <label className="sim-control" key={name}>
                <span><b>{config.label}</b><strong>{formatValue(value, config.unit)}</strong></span>
                <input type="range" min={config.min} max={config.max} step={config.step} value={value} onChange={(event) => updateValue(name, Number(event.target.value))}/>
                <div><small>{config.min} {config.unit}</small><input type="number" min={config.min} max={config.max} step={config.step} value={value} onChange={(event) => updateValue(name, Number(event.target.value))}/><small>{config.max} {config.unit}</small></div>
              </label>;
            })}
            {Object.hasOwn(current.values, "door_open") && <label className="sim-toggle">
              <span><b>État de la porte</b><small>Projetable, sans règle de corrélation multi-capteurs</small></span>
              <input type="checkbox" checked={current.values.door_open} onChange={(event) => updateValue("door_open", event.target.checked)}/>
              <i aria-hidden="true"/><em>{current.values.door_open ? "Ouverte" : "Fermée"}</em>
            </label>}
          </div>
          <button className="btn primary full" disabled={loading} onClick={evaluate}><Play size={17}/>{loading ? "Évaluation…" : "Évaluer le scénario"}</button>
          {error && <p className="form-error">{error}</p>}
        </section>

        <div className="sim-results-column">
          <section className="panel sim-comparison-panel">
            <div className="panel-head">
              <div><span className="section-kicker">TWIN AVANT → SCÉNARIO → TWIN APRÈS</span>{result && <span className="muted-count">{result.hive.name}</span>}</div>
              {result ? <Badge tone={decisionTone(result.validation.decision)}>{result.validation.decision.toUpperCase()}</Badge> : <Badge tone="neutral">NON ÉVALUÉ</Badge>}
            </div>
            {!result ? <div className="sim-result-placeholder">
              <ShieldCheck size={38}/><h3>Le contexte fiable est chargé</h3><p>Choisissez un scénario puis exécutez le moteur pour comparer les états.</p>
            </div> : <>
              <div className="sim-clock-proof">
                <Clock size={16}/><span>Dernière mesure <b>{formatDate(result.simulation_clock.baseline_observed_at)}</b></span><ArrowRight size={15}/><span>Horloge simulée <b>{formatDate(result.simulation_clock.simulated_observed_at)}</b></span>
              </div>
              <div className="table-wrap"><table className="sim-comparison-table"><thead><tr><th>Métrique</th><th>Twin fiable avant</th><th>Valeur simulée</th><th>Twin virtuel après</th><th>Effet</th></tr></thead><tbody>
                {result.twin_preview.comparisons.map((item) => <tr key={item.metric} className={item.changed ? "changed" : ""}>
                  <td><strong>{METRIC_LABELS[item.metric] || item.metric}</strong><small className="cell-sub">{item.metric}</small></td>
                  <td>{formatValue(item.before, item.unit)}</td>
                  <td><strong>{formatValue(item.simulated, item.unit)}</strong></td>
                  <td>{formatValue(item.after, item.unit)}</td>
                  <td>{item.changed ? <Badge tone="ok">MODIFIÉ</Badge> : <Badge tone="neutral">CONSERVÉ</Badge>}</td>
                </tr>)}
              </tbody></table></div>
            </>}
          </section>

          {result && <div className="sim-evidence-grid">
            <section className="panel sim-rule-evidence">
              <div className="panel-head"><span className="section-kicker">PREUVES DE VALIDATION</span><code>{result.validation.ruleset_version}</code></div>
              {result.rule_families.map((family) => <div className="sim-family" key={family.family}>
                <span className={`sim-family-state ${family.status.toLowerCase()}`}>{family.status === "CONFORM" ? <Check size={15}/> : family.status === "WARNING" ? <WarningCircle size={15}/> : <X size={15}/>}</span>
                <span><strong>{familyLabel(family.family)}</strong><small>{family.rules.length} règle(s) exécutée(s)</small></span>
                <Badge tone={family.status === "CONFORM" ? "ok" : family.status === "WARNING" ? "warn" : "bad"}>{family.status}</Badge>
                <div>{family.rules.filter((rule) => !rule.passed).map((rule) => <p key={rule.code}><code>{rule.code}</code>{rule.message}</p>)}</div>
              </div>)}
            </section>

            <aside className="panel sim-decision-proof">
              <div className="panel-head"><span className="section-kicker">DÉCISION ET IMPACT</span></div>
              <div className={`sim-decision-hero ${decisionTone(result.validation.decision)}`}>
                <span>{result.validation.decision === "accepted" ? <Check/> : <WarningCircle/>}</span>
                <div><small>DÉCISION DE CONFIANCE</small><strong>{result.validation.decision.toUpperCase()}</strong><p>Score {Math.round(result.validation.score * 100)}/100</p></div>
              </div>
              <dl className="sim-decision-list">
                <div><dt>Politique de projection</dt><dd>{result.twin_preview.projection_status}</dd></div>
                <div><dt>Santé avant</dt><dd>{result.twin_preview.health_before}</dd></div>
                <div><dt>Santé simulée après</dt><dd>{result.twin_preview.health_after}</dd></div>
                <div><dt>Effet attendu</dt><dd>{effectLabel(result.expected_effect)}</dd></div>
              </dl>
              {result.twin_preview.reason_codes.length > 0 && <div className="sim-reasons"><Info size={16}/><span><strong>Interprétation TwinStatePolicy</strong>{result.twin_preview.reason_codes.map((code) => <code key={code}>{code}</code>)}</span></div>}
              <div className="sim-readonly-proof"><ShieldCheck size={18}/><span><strong>Aucune sortie réelle appelée</strong><small>0 objet créé · 0 événement publié · Twin inchangé</small></span></div>
            </aside>
          </div>}
        </div>
      </div>
    </>}
  </>;
}
