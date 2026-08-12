import { useState } from "react";
import { ArrowRight, WarningCircle } from "../phosphorShim";
import FlowMapExplorer from "./FlowMapExplorer";
import {
  Box, Braces, ClipboardCheck, Cloud, Database, FileJson,
  Fingerprint, PlugZap, RadioTower, Router, Server, ShieldCheck,
} from "lucide-react";

function NodeIllustration({ type }) {
  if (type === "sources") return <span className="route-scene sources"><RadioTower /><i /><Router /><i /><Cloud /><Server /></span>;
  if (type === "adapter") return <span className="route-scene adapter"><FileJson /><i /><PlugZap /><i /><Braces /></span>;
  if (type === "idempotency") return <span className="route-scene idempotency"><Database /><Fingerprint /></span>;
  if (type === "validation") return <span className="route-scene validation"><ClipboardCheck /><ShieldCheck /></span>;
  return <span className="route-scene twin"><Box /><i /><Server /></span>;
}

function FlowNode({ step, title, detail, status, type, onClick, tone = "blue", branches }) {
  return <button type="button" className={`operational-node ${tone} ${branches ? "has-branches" : ""}`} onClick={onClick}>
    <span className="operational-step">{step}</span>
    <NodeIllustration type={type} />
    <strong>{title}</strong>
    <small>{detail}</small>
    <em>{status}</em>
  </button>;
}

export default function OperationalFlowMap({ go, summary, candidateCount, isLive }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const value = (number) => summary ? number : "—";
  const quarantineCount = summary
    ? (summary.technical_quarantines || 0) + (summary.rejected || 0)
    : "—";
  return <section className="operational-flow panel">
    <div className="panel-head"><div><span className="section-kicker">CARTE DE FLUX OPÉRATIONNEL</span><span className={isLive ? "live-dot" : "muted-count"}>{isLive ? "Flux actif" : "En attente de données"}</span></div><div className="flow-map-actions"><button type="button" className="text-btn" onClick={() => setIsExpanded(true)}>Agrandir la cartographie <ArrowRight /></button><button type="button" className="text-btn" onClick={() => go("flow-detail")}>Voir la traçabilité <ArrowRight /></button></div></div>
    <div className="operational-main-flow">
      <FlowNode step="1" title="Sources IoT" detail="ChirpStack · MQTT · Simulateur" status="TRAME REÇUE" type="sources" tone="orange" onClick={() => go("sources")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="2" title="Contrat + Adapter" detail="RawIoTEnvelope → Command" status="NORMALISÉ" type="adapter" onClick={() => go("mapping")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="3" title="Idempotence" detail={`${value(summary?.duplicates)} doublon(s) arrêté(s)`} status="IDENTITÉ CONTRÔLÉE" type="idempotency" tone="purple" onClick={() => go("flow-detail")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="4" title="Validation" detail={`${value(summary?.traces_total)} décision(s) tracée(s)`} status="DÉCISION" type="validation" tone="green" branches onClick={() => go("validation")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="5" title="HiveTwin" detail={`${value(summary?.twins_online)} / ${value(summary?.twins_total)} Twin(s) en ligne`} status="ÉTAT FIABLE" type="twin" tone="purple" onClick={() => go("twins")} />
    </div>
    <div className="operational-outcomes" aria-label="Issues possibles de la validation et de l'idempotence">
      <button type="button" className="outcome accepted" onClick={() => go("twins")}><span>ACCEPTED</span><ArrowRight /> Mise à jour du Twin <b>{value(summary?.accepted)}</b></button>
      <button type="button" className="outcome suspicious" onClick={() => go("suspicious")}><span>CANDIDATE</span><ArrowRight /> Observation à examiner <b>{candidateCount ?? "—"}</b></button>
      <button type="button" className="outcome rejected" onClick={() => go("validation")}><span>QUARANTAINE</span><WarningCircle /> Événement isolé <b>{quarantineCount}</b></button>
      <button type="button" className="outcome neutral" onClick={() => go("flow-detail")}><span>DOUBLON</span><ArrowRight /> Aucune mesure créée <b>{value(summary?.duplicates)}</b></button>
    </div>
    {isExpanded && <FlowMapExplorer go={go} onClose={() => setIsExpanded(false)} summary={summary} candidateCount={candidateCount} isLive={isLive} />}
  </section>;
}
