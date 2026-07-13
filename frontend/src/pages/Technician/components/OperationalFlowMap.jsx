import { ArrowRight, BracketsCurly, Broadcast, Cube, Database, ShieldCheck, WarningCircle } from "../phosphorShim";
import { createElement } from "react";

function FlowNode({ step, title, detail, status, Icon, onClick, tone = "blue" }) {
  return <button className={`operational-node ${tone}`} onClick={onClick}>
    <span className="operational-step">{step}</span>
    <span className="operational-icon">{createElement(Icon, { size: 22 })}</span>
    <strong>{title}</strong>
    <small>{detail}</small>
    <em>{status}</em>
  </button>;
}

export default function OperationalFlowMap({ go, summary, isLive }) {
  const value = (number) => summary ? number : "—";
  return <section className="operational-flow panel">
    <div className="panel-head"><div><span className="section-kicker">CARTE DE FLUX OPÉRATIONNEL</span><span className={isLive ? "live-dot" : "muted-count"}>{isLive ? "Flux actif" : "En attente de données"}</span></div><button className="text-btn" onClick={() => go("flow-detail")}>Voir la traçabilité <ArrowRight /></button></div>
    <div className="operational-main-flow">
      <FlowNode step="1" title="Sources IoT" detail="ChirpStack · MQTT · Simulateur" status="TRAME REÇUE" Icon={Broadcast} tone="orange" onClick={() => go("sources")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="2" title="Contrat + Adapter" detail="RawIoTEnvelope → Command" status="NORMALISÉ" Icon={BracketsCurly} tone="blue" onClick={() => go("mapping")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="3" title="Idempotence" detail={`${value(summary?.duplicates)} doublon(s) arrêté(s)`} status="IDENTITÉ CONTRÔLÉE" Icon={Database} tone="purple" onClick={() => go("flow-detail")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="4" title="Validation" detail={`${value(summary?.traces_total)} décision(s) tracée(s)`} status="DÉCISION" Icon={ShieldCheck} tone="green" onClick={() => go("validation")} />
      <ArrowRight className="operational-arrow" />
      <FlowNode step="5" title="HiveTwin" detail={`${value(summary?.twins_online)} / ${value(summary?.twins_total)} Twin(s) en ligne`} status="ÉTAT FIABLE" Icon={Cube} tone="purple" onClick={() => go("twins")} />
    </div>
    <div className="operational-outcomes" aria-label="Issues possibles de la validation">
      <button className="outcome accepted" onClick={() => go("twins")}><span>ACCEPTED</span><ArrowRight /> Mise à jour du Twin <b>{value(summary?.accepted)}</b></button>
      <button className="outcome suspicious" onClick={() => go("suspicious")}><span>CANDIDATE</span><ArrowRight /> Observation à examiner <b>{value(summary?.suspicious)}</b></button>
      <button className="outcome rejected" onClick={() => go("validation")}><span>QUARANTAINE</span><WarningCircle /> Événement isolé <b>{value(summary?.technical_quarantines)}</b></button>
      <div className="outcome neutral"><span>DOUBLON</span><ArrowRight /> Aucune mesure créée <b>{value(summary?.duplicates)}</b></div>
    </div>
  </section>;
}
