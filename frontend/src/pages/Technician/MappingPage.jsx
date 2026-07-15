import { useEffect, useMemo, useState } from "react";
import { dryRunTechnicianMapping } from "../../api/technician";
import {
  ArrowLeft, ArrowRight, Broadcast, CheckCircle, Cube, Flask,
  ShieldCheck, TreeStructure, WarningCircle,
} from "./phosphorShim";
import { getAdapterDefinition } from "./adapterRegistry";
import { Badge, PageHeader } from "./components/UI";

function MappingFlow({ adapter }) {
  const steps = [
    { label: "ENVELOPPE", value: "RawIoTEnvelope", icon: Broadcast, tone: "orange" },
    { label: "CONTRAT", value: adapter.schema, icon: ShieldCheck, tone: "blue" },
    { label: "ADAPTER", value: adapter.name, icon: TreeStructure, tone: "green" },
    { label: "SORTIE", value: "MeasurementCommand v1", icon: Cube, tone: "purple" },
  ];

  return <div className="mapping-flow" aria-label="Flux de mapping">
    {steps.map((step, index) => {
      const Icon = step.icon;
      return <div className="mapping-flow-fragment" key={step.label}>
        <div className="mapping-flow-step">
          <span className={`mapping-flow-icon ${step.tone}`}><Icon size={20}/></span>
          <span><small>{step.label}</small><strong>{step.value}</strong></span>
        </div>
        {index < steps.length - 1 && <ArrowRight className="mapping-flow-arrow" size={20}/>} 
      </div>;
    })}
  </div>;
}

function FieldState({ result, target }) {
  if (!result) return <Badge tone="neutral">Règle déclarée</Badge>;
  if (result.status !== "mapped") return <Badge tone="bad">Non produit</Badge>;
  if (result.produced_fields.includes(target)) {
    return <span className="mapping-field-ok"><CheckCircle size={17}/> Produit</span>;
  }
  return <Badge tone="neutral">Optionnel absent</Badge>;
}

function MappingResult({ result, running, jsonError }) {
  if (jsonError) {
    return <div className="mapping-result error">
      <WarningCircle size={22}/><div><strong>JSON invalide</strong><p>{jsonError}</p></div>
    </div>;
  }
  if (running) {
    return <div className="mapping-result pending"><Flask size={22}/><div><strong>Test du mapping en cours</strong><p>Aucune donnée ne sera persistée.</p></div></div>;
  }
  if (!result) {
    return <div className="mapping-result idle"><Flask size={22}/><div><strong>Test technique prêt</strong><p>Le contrat source et l'adapter seront exécutés sans idempotence, validation métier ni écriture en base.</p></div></div>;
  }

  const success = result.status === "mapped";
  return <div className={`mapping-result ${success ? "success" : "error"}`}>
    {success ? <CheckCircle size={22}/> : <WarningCircle size={22}/>} 
    <div className="mapping-result-body">
      <div className="mapping-result-title">
        <strong>{success ? "Mapping réussi" : "Mapping refusé"}</strong>
        <Badge tone={success ? "ok" : "bad"}>{result.duration_ms} ms</Badge>
      </div>
      <p>{success
        ? `${result.produced_fields.length} champs produits avec la stratégie « ${result.strategy} ».`
        : `${result.error?.code || "MAPPING_FAILED"} : ${result.error?.message || "Erreur de mapping"}`}
      </p>
      <div className="mapping-result-steps">
        {result.steps.map((step, index) => <span key={`${step.name}-${index}`}>
          <Badge tone={step.status === "PASS" ? "ok" : "bad"}>{step.status}</Badge>
          <b>{step.name}</b><small>{step.detail}</small>
        </span>)}
      </div>
      {result.warnings?.map((warning) => <p className="mapping-warning" key={warning.code}>
        {warning.code} : {warning.message}
      </p>)}
      <small className="mapping-persistence">Persistance : aucune</small>
    </div>
  </div>;
}

export default function MappingPage({ go, selectedAdapterId }) {
  const adapter = getAdapterDefinition(selectedAdapterId);
  const [payloadText, setPayloadText] = useState(adapter.payloadExample);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [jsonError, setJsonError] = useState("");

  useEffect(() => {
    setPayloadText(adapter.payloadExample);
    setResult(null);
    setJsonError("");
  }, [adapter]);

  const commandOutput = useMemo(() => {
    if (!result?.command) return "Exécutez le test pour produire la commande canonique.";
    return JSON.stringify(result.command, null, 2);
  }, [result]);

  const runDryRun = async () => {
    let payload;
    setJsonError("");
    setResult(null);
    try {
      payload = JSON.parse(payloadText);
    } catch (error) {
      setJsonError(error.message);
      return;
    }

    setRunning(true);
    try {
      setResult(await dryRunTechnicianMapping(adapter.id, payload));
    } catch (error) {
      const detail = error.response?.data?.detail;
      setResult({
        status: "failed",
        duration_ms: 0,
        strategy: "non exécutée",
        steps: [],
        produced_fields: [],
        warnings: [],
        error: {
          code: "HTTP_ERROR",
          message: typeof detail === "string" ? detail : "Le backend n'a pas pu exécuter le test.",
        },
      });
    } finally {
      setRunning(false);
    }
  };

  return <>
    <PageHeader
      eyebrow={`ADAPTER — ${adapter.payloadType.toUpperCase()}`}
      title={`Mapping · ${adapter.name}`}
      subtitle={`Contrat ${adapter.contract} vers MeasurementCommand v1.`}
      actions={<>
        <button type="button" className="btn secondary" onClick={() => go("adapters")}><ArrowLeft/> Retour au registre</button>
        <button type="button" className="btn primary" onClick={runDryRun} disabled={running}><Flask/> {running ? "Test en cours" : "Tester ce mapping"}</button>
      </>}
    />

    <MappingFlow adapter={adapter}/>

    <section className="mapping-meta" aria-label="Traçabilité du mapping">
      <span><small>IMPLÉMENTATION</small><code>{adapter.implementation}</code></span>
      <span><small>CONTRAT D'ENTRÉE</small><strong>{adapter.contract}</strong></span>
      <span><small>STRATÉGIES SUPPORTÉES</small><strong>{adapter.strategies.join(" · ")}</strong></span>
      <span><small>GESTION DE VERSION</small><strong>Code et tests versionnés</strong></span>
    </section>

    <section className="panel mapping-table-panel">
      <div className="panel-head"><span className="section-kicker">CORRESPONDANCE DES CHAMPS</span><Badge>{adapter.contract}</Badge></div>
      <div className="table-wrap"><table><thead><tr><th>Champ source</th><th/><th>Champ interne</th><th>Type</th><th>Transformation</th><th>Obligation</th><th>État du dernier test</th></tr></thead><tbody>
        {adapter.fields.map((field) => <tr key={field[0]}>
          <td><code>{field[0]}</code></td><td><ArrowRight size={15}/></td><td><code className="code-green">{field[1]}</code></td>
          <td>{field[2]}</td><td>{field[3]}</td><td><Badge tone={field[4] ? "warn" : "neutral"}>{field[4] ? "Requis" : "Optionnel"}</Badge></td>
          <td><FieldState result={result} target={field[1]}/></td>
        </tr>)}
      </tbody></table></div>
    </section>

    <div className="mapping-test-grid">
      <section className="panel mapping-editor">
        <div className="panel-head"><span className="section-kicker">PAYLOAD EXTERNE MODIFIABLE</span><Badge tone="neutral">JSON</Badge></div>
        <textarea value={payloadText} onChange={(event) => setPayloadText(event.target.value)} spellCheck="false" aria-label="Payload JSON à tester"/>
      </section>
      <section className="panel mapping-output">
        <div className="panel-head"><span className="section-kicker">COMMANDE CANONIQUE PRODUITE</span><Badge tone={result?.status === "mapped" ? "ok" : "neutral"}>{result?.status === "mapped" ? "Mappée" : "En attente"}</Badge></div>
        <pre className={result?.status === "mapped" ? "green-code" : ""}>{commandOutput}</pre>
      </section>
    </div>

    <MappingResult result={result} running={running} jsonError={jsonError}/>

    <div className="mapping-next-step">
      <span><strong>Étape suivante distincte</strong><small>Idempotence, règles qualité et décision métier.</small></span>
      <button type="button" className="text-btn" onClick={() => go("lab")}>Ouvrir le Laboratoire complet <ArrowRight size={16}/></button>
    </div>
  </>;
}
