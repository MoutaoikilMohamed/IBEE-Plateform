"use client";

import { useMemo, useState } from "react";
import {
  BracketsCurly,
  Check,
  CheckCircle,
  Clock,
  Cube,
  Flask,
  Info,
  Play,
  ShieldCheck,
  WarningCircle,
  X,
} from "./phosphorShim";
import { executeTechnicianPipelineSandbox } from "../../api/technician";
import { Badge, PageHeader } from "./components/UI";

const sourceOptions = [
  ["chirpstack", "ChirpStack"],
  ["mqtt", "MQTT"],
  ["simulator", "Simulateur"],
];

const metricLabels = {
  temperature_c: "Température",
  humidity_pct: "Humidité",
  sound_level: "Niveau sonore",
  door_open: "Porte",
  weight_kg: "Poids",
  gps_lat: "Latitude",
  gps_lng: "Longitude",
  battery_v: "Batterie",
  rssi: "RSSI",
  snr: "SNR",
};

function createPayload(source) {
  const now = new Date().toISOString();
  const eventSuffix = Date.now().toString().slice(-8);
  if (source === "mqtt") {
    return JSON.stringify({
      device_eui: "70B3D57ED0045678",
      observed_at: now,
      message_id: `mqtt-lab-${eventSuffix}`,
      measurements: {
        temperature: 28.4,
        humidity: 61,
        weightKg: 41.8,
        battery_v: 3.9,
      },
    }, null, 2);
  }
  if (source === "simulator") {
    return JSON.stringify({
      device_eui: "70B3D57ED0045678",
      observed_at: now,
      event_id: `simulation-lab-${eventSuffix}`,
      measurements: {
        temperature: 27.1,
        humidity: 59,
        weightKg: 41.8,
        battery_v: 3.9,
      },
    }, null, 2);
  }
  return JSON.stringify({
    deviceInfo: { devEui: "70B3D57ED0045678" },
    deduplicationId: `uplink-lab-${eventSuffix}`,
    time: now,
    rxInfo: [{ rssi: -87, snr: 6.5 }],
    object: {
      temperature: 34.2,
      humidity: 62,
      weightKg: 41.8,
      battery_v: 3.9,
    },
  }, null, 2);
}

function outcomeTone(outcome) {
  if (outcome === "accepted") return "ok";
  if (outcome === "suspicious") return "warn";
  if (outcome === "duplicate") return "neutral";
  return "bad";
}

function stepTone(status) {
  if (["PASS", "RESOLVED"].includes(status)) return "pass";
  if (["WARNING", "SIMULATED"].includes(status)) return "simulated";
  if (["DUPLICATE", "SKIPPED"].includes(status)) return "skipped";
  return "fail";
}

function StepIcon({ status }) {
  if (["PASS", "RESOLVED"].includes(status)) return <Check size={16}/>;
  if (["WARNING", "SIMULATED"].includes(status)) return <Info size={16}/>;
  if (["DUPLICATE", "SKIPPED"].includes(status)) return <Clock size={16}/>;
  return <X size={16}/>;
}

function formatMetric(value, unit) {
  if (value === null || value === undefined) return "—";
  if (unit === "boolean") return Number(value) === 1 ? "Ouverte" : "Fermée";
  return `${Number.isInteger(value) ? value : Number(value).toFixed(1)}${unit ? ` ${unit}` : ""}`;
}

function resultMessage(result) {
  if (result.status === "failed") return "Le payload est arrêté avant toute décision métier.";
  if (result.outcome === "accepted") return "Projection simulée autorisée ; aucune écriture réelle n’est effectuée.";
  if (result.outcome === "suspicious") return "Observation candidate simulée ; l’état fiable du Twin reste conservé.";
  if (result.outcome === "rejected") return "Quarantaine simulée ; le Twin opérationnel reste inchangé.";
  if (result.outcome === "duplicate") return "Doublon détecté en lecture seule ; validation et projection arrêtées.";
  return "Conflit d’identité détecté ; aucun effet métier n’est autorisé.";
}

export default function LabPage() {
  const [source, setSource] = useState("chirpstack");
  const [payloadText, setPayloadText] = useState(() => createPayload("chirpstack"));
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState("");

  const parsedPayload = useMemo(() => {
    try {
      const value = JSON.parse(payloadText);
      return value && typeof value === "object" && !Array.isArray(value)
        ? { value, error: "" }
        : { value: null, error: "Le payload doit être un objet JSON." };
    } catch (error) {
      return { value: null, error: error.message };
    }
  }, [payloadText]);

  const selectSource = (nextSource) => {
    setSource(nextSource);
    setPayloadText(createPayload(nextSource));
    setResult(null);
    setRequestError("");
  };

  const clearPayload = () => {
    setPayloadText("");
    setResult(null);
    setRequestError("");
  };

  const execute = async () => {
    if (!parsedPayload.value || loading) return;
    setLoading(true);
    setRequestError("");
    try {
      setResult(await executeTechnicianPipelineSandbox(source, parsedPayload.value));
    } catch (error) {
      setResult(null);
      setRequestError(
        error.response?.data?.detail || error.message || "Le laboratoire est indisponible.",
      );
    } finally {
      setLoading(false);
    }
  };

  const failedRules = result?.validation?.rule_results?.filter((rule) => !rule.passed) || [];
  const passedRuleCount = result?.validation?.rule_results?.filter((rule) => rule.passed).length || 0;

  return <>
    <PageHeader
      eyebrow="LABORATOIRE IOT"
      title="Tester un payload dans le pipeline"
      subtitle="Exécutez les composants réels avec des sorties sandbox, sans modifier les données fiables."
      actions={<button className="btn secondary" onClick={clearPayload}>Effacer</button>}
    />

    <div className="sandbox-banner" role="status">
      <Flask size={20}/>
      <span><strong>MODE SANDBOX</strong>Aucune persistance métier, aucune notification et aucune mise à jour réelle du HiveTwin.</span>
      <Badge tone="warn">LECTURE SEULE</Badge>
    </div>

    <div className="lab-layout sandbox-lab-layout">
      <section className="panel editor-panel sandbox-editor">
        <div className="panel-head">
          <span className="section-kicker">PAYLOAD D’ENTRÉE</span>
          <div className="filters" role="tablist" aria-label="Source du payload">
            {sourceOptions.map(([value, label]) => <button
              className={`filter ${source === value ? "active" : ""}`}
              role="tab"
              aria-selected={source === value}
              key={value}
              onClick={() => selectSource(value)}
            >{label}</button>)}
          </div>
        </div>
        <textarea
          aria-label="Payload JSON à tester"
          value={payloadText}
          onChange={(event) => {
            setPayloadText(event.target.value);
            setResult(null);
            setRequestError("");
          }}
          spellCheck={false}
        />
        <div className="editor-footer">
          <span className={parsedPayload.error ? "json-state invalid" : "json-state valid"}>
            {parsedPayload.error ? <WarningCircle/> : <CheckCircle/>}
            {parsedPayload.error || "Objet JSON valide"}
          </span>
          <button
            className="btn primary"
            disabled={!parsedPayload.value || loading}
            onClick={execute}
          ><Play/>{loading ? "Exécution…" : "Exécuter le pipeline"}</button>
        </div>
      </section>

      <section className="panel result-panel sandbox-result" aria-live="polite">
        <div className="panel-head">
          <span className="section-kicker">PARCOURS SIMULÉ</span>
          {result && <Badge tone={outcomeTone(result.outcome)}>{result.outcome.toUpperCase()}</Badge>}
        </div>

        {!result && !requestError && !loading && <div className="empty-state">
          <Flask size={42}/><h3>Prêt pour le dry-run</h3>
          <p>Le contrat, l’adapter, l’idempotence, les règles et la projection prévisionnelle apparaîtront ici.</p>
        </div>}
        {loading && <div className="empty-state"><Clock size={38}/><h3>Pipeline en cours</h3><p>Les composants sont exécutés sans ouvrir de transaction métier.</p></div>}
        {requestError && <div className="sandbox-request-error"><WarningCircle/><strong>Exécution impossible</strong><span>{requestError}</span></div>}

        {result && <div className="test-result sandbox-test-result">
          <div className={`result-score ${outcomeTone(result.outcome)}`}>
            <span>{["accepted", "suspicious"].includes(result.outcome) ? <ShieldCheck/> : <WarningCircle/>}</span>
            <div><small>RÉSULTAT DU DRY-RUN</small><strong>{result.outcome.toUpperCase()}</strong><p>{resultMessage(result)}</p></div>
            <code>{result.sandbox_trace_id}</code>
          </div>
          <div className="sandbox-step-list">{result.steps.map((step) => <div className={stepTone(step.status)} key={`${step.sequence}-${step.stage}`}>
            <span className="sandbox-step-icon"><StepIcon status={step.status}/></span>
            <span><small>{step.stage}</small><strong>{step.component}</strong><em>{step.detail}</em></span>
            <Badge tone={stepTone(step.status) === "pass" ? "ok" : stepTone(step.status) === "simulated" ? "warn" : stepTone(step.status) === "fail" ? "bad" : "neutral"}>{step.status}</Badge>
            <b>{step.duration_ms.toFixed(2)} ms</b>
          </div>)}</div>
          <div className="sandbox-proof"><ShieldCheck size={17}/><span><strong>Zéro effet de bord</strong>{result.persistence.objects_created.length} objet créé · notification {result.persistence.notifications_published ? "publiée" : "désactivée"}</span><b>{result.duration_ms.toFixed(2)} ms</b></div>
        </div>}
      </section>
    </div>

    {result && <div className="sandbox-artifact-grid">
      <section className="panel sandbox-command">
        <div className="panel-head"><span className="section-kicker">MEASUREMENTCOMMAND</span><Badge tone={result.command ? "ok" : "neutral"}>{result.versions.canonical_contract}</Badge></div>
        {result.command ? <pre>{JSON.stringify(result.command, null, 2)}</pre> : <div className="empty-state small"><BracketsCurly/><span>Aucune commande produite.</span></div>}
      </section>

      <section className="panel sandbox-validation">
        <div className="panel-head"><span className="section-kicker">PREUVE DE VALIDATION</span>{result.validation && <Badge tone={outcomeTone(result.validation.decision)}>{Math.round(result.validation.score * 100)}/100</Badge>}</div>
        {!result.validation && <div className="empty-state small"><ShieldCheck/><span>Validation non exécutée après l’arrêt du pipeline.</span></div>}
        {result.validation && <>
          <div className="sandbox-rule-summary"><span><CheckCircle/>{passedRuleCount} règles conformes</span><span className={failedRules.length ? "has-failures" : ""}><WarningCircle/>{failedRules.length} violation(s)</span></div>
          <div className="sandbox-rule-list">{result.validation.rule_results.map((rule) => <div key={rule.code} className={rule.passed ? "passed" : rule.severity}>
            {rule.passed ? <Check size={15}/> : <WarningCircle size={15}/>}
            <span><strong>{rule.code}</strong><small>{rule.message}</small></span>
            <Badge tone={rule.passed ? "ok" : rule.severity === "error" ? "bad" : "warn"}>{rule.passed ? "PASS" : rule.severity.toUpperCase()}</Badge>
          </div>)}</div>
        </>}
      </section>
    </div>}

    {result?.twin_preview && <section className="panel sandbox-twin-preview">
      <div className="panel-head">
        <div><span className="section-kicker">PRÉVISUALISATION DU HIVETWIN</span><span className="muted-count">{result.business_context?.hive_name || "Ruche non résolue"}</span></div>
        <Badge tone={result.twin_preview.projection_status === "AUTHORIZED" ? "ok" : "warn"}>{result.twin_preview.projection_status}</Badge>
      </div>
      <div className="sandbox-twin-status">
        <span><small>Santé avant</small><strong>{result.twin_preview.health_before || "unknown"}</strong></span>
        <Cube size={22}/>
        <span><small>Décision validation</small><strong>{result.validation?.decision || result.outcome}</strong></span>
        <Cube size={22}/>
        <span><small>Santé prévisualisée</small><strong>{result.twin_preview.health_after || result.twin_preview.health_before || "unknown"}</strong></span>
      </div>
      <div className="table-wrap"><table className="sandbox-comparison-table"><thead><tr><th>Métrique</th><th>Avant fiable</th><th>Mesure simulée</th><th>Après prévisualisation</th><th>Effet</th></tr></thead><tbody>
        {result.twin_preview.comparisons.length === 0 && <tr><td colSpan="5" className="validation-empty-row">Aucune métrique à comparer pour ce parcours.</td></tr>}
        {result.twin_preview.comparisons.map((metric) => <tr key={metric.metric}>
          <td><strong>{metricLabels[metric.metric] || metric.metric}</strong><small className="cell-sub">{metric.metric}</small></td>
          <td>{formatMetric(metric.before, metric.unit)}</td>
          <td>{formatMetric(metric.simulated, metric.unit)}</td>
          <td><strong>{formatMetric(metric.after, metric.unit)}</strong></td>
          <td><Badge tone={metric.changed ? "ok" : "neutral"}>{metric.changed ? "PROJETÉ" : "CONSERVÉ"}</Badge></td>
        </tr>)}
      </tbody></table></div>
      <div className="sandbox-version-strip">
        <span><small>Contrat source</small><code>{result.versions.source_contract || "non résolu"}</code></span>
        <span><small>Contrat canonique</small><code>{result.versions.canonical_contract}</code></span>
        <span><small>Ruleset</small><code>{result.versions.ruleset}</code></span>
        <span><small>Checksum</small><code title={result.versions.ruleset_checksum}>{result.versions.ruleset_checksum.slice(0, 12)}</code></span>
        <span><small>Politique Twin</small><code>{result.versions.twin_policy}</code></span>
      </div>
    </section>}
  </>;
}
