import { CaretRight, Clock, Cube, Eye, Flask, Pause, ShieldCheck, Broadcast } from "@phosphor-icons/react";
import { measurements } from "./data";
import { Badge, HivePreview, MeasurementTable, Metric, PageHeader, PipelineRibbon } from "./components/UI";

export default function PipelinePage({ go }) {
  return <><PageHeader eyebrow="SUPERVISION DE BOUT EN BOUT" title="Pipeline IoT" subtitle="Suivez une mesure depuis sa source jusqu’au jumeau numérique." actions={<><button className="btn secondary"><Pause/> Mettre en pause</button><button className="btn primary" onClick={() => go("lab")}><Flask/> Tester une mesure</button></>}/>
    <PipelineRibbon go={go}/>
    <div className="metric-row"><Metric icon={Broadcast} label="Sources actives" value="3 / 4" sub="1 à configurer"/><Metric icon={ShieldCheck} label="Taux d’acceptation" value="94.8 %" sub="Dernières 24 heures" tone="green"/><Metric icon={Clock} label="Latence moyenne" value="1.4 s" sub="Objectif < 2 s" tone="blue"/><Metric icon={Cube} label="Twins synchronisés" value="12 / 12" sub="Mise à jour temps réel" tone="purple"/></div>
    <div className="content-grid two-thirds"><section className="panel"><div className="panel-head"><div><span className="section-kicker">INGESTION EN TEMPS RÉEL</span><span className="live-dot">Flux actif</span></div><button className="text-btn" onClick={() => go("flow-detail")}>Voir la traçabilité <CaretRight/></button></div><MeasurementTable measurements={measurements} go={go}/></section>
      <section className="panel twin-preview"><div className="panel-head"><span className="section-kicker">IMPACT SUR LE JUMEAU</span><Badge>Normal</Badge></div><div className="sync-line"><span>Dernière synchronisation</span><strong>13/07/2026 · 10:42:19</strong></div><HivePreview/><div className="sensor-pills"><span>TEMP <b>34.2°</b></span><span>HUM <b>62%</b></span><span>POIDS <b>41.8kg</b></span></div><button className="btn full secondary" onClick={() => go("twin")}><Eye/> Ouvrir le Digital Twin</button></section>
    </div></>;
}
