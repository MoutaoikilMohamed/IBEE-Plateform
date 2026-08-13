import {
  ArrowRight, Broadcast, Cube, Door, Drop, HardDrives, Scales,
  ShieldCheck, Thermometer
} from "../phosphorShim";
import { createElement } from "react";
import ibeeHive from "../../../assets/ibee.png";

export function Badge({ children, tone = "ok" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function SensorIcon({ sensor }) {
  const Icon = sensor.startsWith("TEMP") ? Thermometer
    : sensor.startsWith("HUM") ? Drop
    : sensor.startsWith("WEIGHT") ? Scales
    : sensor.startsWith("DOOR") ? Door : HardDrives;
  return <span className="sensor-icon"><Icon size={18} weight="bold" /></span>;
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return <div className="page-header">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    <div className="header-actions">{actions}</div>
  </div>;
}

export function Metric({ icon, label, value, sub, tone }) {
  return <div className="metric"><span className={`metric-icon ${tone || ""}`}>{createElement(icon, { size: 20, weight: "duotone" })}</span><div><span>{label}</span><strong>{value}</strong><small>{sub}</small></div></div>;
}

export function PipelineRibbon({ go, source = "Source IoT", decision = "Décision enregistrée", rulesLabel = "Règles évaluées", hiveName = "Twin synchronisé", health = "État métier calculé", onTrace }) {
  return <div className="pipeline-ribbon">
    <button onClick={() => go?.("source-detail")} className="pipeline-step"><span className="step-number orange">1</span><span><small>SOURCE</small><strong>{source}</strong><em>Trame reçue</em></span></button>
    <ArrowRight size={18} className="flow-arrow" />
    <button onClick={() => go?.("mapping")} className="pipeline-step"><span className="step-number orange">2</span><span><small>CONTRAT & ADAPTER</small><strong>MeasurementCommand</strong><em>Normalisée</em></span></button>
    <ArrowRight size={18} className="flow-arrow" />
    <button onClick={() => onTrace ? onTrace() : go?.("flow-detail")} className="pipeline-step"><span className="step-number green">3</span><span><small>IDEMPOTENCE & VALIDATION</small><strong>{decision}</strong><em>{rulesLabel}</em></span></button>
    <ArrowRight size={18} className="flow-arrow" />
    <button onClick={() => go?.("twin")} className="pipeline-step"><span className="step-number navy">4</span><span><small>TWIN OPÉRATIONNEL</small><strong>{hiveName}</strong><em>{health}</em></span></button>
  </div>;
}

export function HivePreview({ className = "hive-image", alt = "Jumeau numérique de la Ruche 1" }) {
  return <img src={ibeeHive} alt={alt} className={className} />;
}

export function MeasurementTable({ measurements, go }) {
  return <div className="table-wrap"><table><thead><tr><th>Capteur</th><th>Valeur</th><th>Source</th><th>Horodatage</th><th>Décision</th><th>Latence</th></tr></thead><tbody>
    {measurements.length === 0 && <tr><td className="empty-table" colSpan="6">Aucune trace reçue pour le moment.</td></tr>}
    {measurements.map((m, i) => <tr key={`${m.sensor}-${i}`} onClick={() => go?.("flow-detail")} className="click-row">
      <td><div className="sensor-cell"><SensorIcon sensor={m.sensor}/><span><strong>{m.sensor}</strong><small>{m.label}</small></span></div></td>
      <td><strong>{m.value}</strong></td><td>{m.source}<small className="cell-sub">/ Adapter</small></td><td>{m.time}</td><td><Badge tone={m.tone}>{m.decision}</Badge></td><td>{m.latency}<ArrowRight size={14}/></td>
    </tr>)}
  </tbody></table></div>;
}

export function ArchitectureSummary() {
  return <div className="mapping-summary">
    <div><span className="source-logo s0"><Broadcast/></span><span><small>ENTRÉE</small><strong>Payload externe</strong></span></div><ArrowRight/>
    <div><span className="adapter-icon a0"><ShieldCheck/></span><span><small>TRANSFORMATION</small><strong>Input Adapter</strong></span></div><ArrowRight/>
    <div><span className="command-icon"><Cube/></span><span><small>SORTIE</small><strong>MeasurementCommand</strong></span></div>
  </div>;
}
