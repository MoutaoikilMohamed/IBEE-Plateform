import { CaretRight, Clock, Cube, Eye, Flask, Pause, ShieldCheck, Broadcast } from "./phosphorShim";
import { measurements } from "./data";
import { Badge, HivePreview, MeasurementTable, Metric, PageHeader } from "./components/UI";
import OperationalFlowMap from "./components/OperationalFlowMap";

const metricLabels = {
  temperature_c: ["TEMP-001", "Température", "°C"],
  humidity_pct: ["HUM-001", "Humidité", "%"],
  weight_kg: ["WEIGHT-001", "Poids", "kg"],
  battery_v: ["BAT-001", "Batterie", "V"],
  sound_level: ["SOUND-001", "Son", "Hz"],
};

function tracesToMeasurements(traces) {
  return traces.flatMap((trace) => {
    const payload = trace.command_payload || {};
    const valueEntry = Object.entries(metricLabels).find(([field]) => payload[field] != null);
    if (!valueEntry) return [];
    const [field, [sensor, label, unit]] = valueEntry;
    const decision = String(trace.decision || "").toUpperCase();
    return [{
      sensor,
      label,
      value: `${payload[field]} ${unit}`,
      source: payload.source || "IoT",
      time: new Date(trace.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      decision,
      latency: "trace",
      tone: decision === "ACCEPTED" ? "ok" : decision === "SUSPICIOUS" ? "warn" : "bad",
    }];
  });
}

export default function PipelinePage({ go, data, openTwin }) {
  const summary = data?.summary;
  const liveMeasurements = tracesToMeasurements(data?.traces || []);
  const displayedMeasurements = liveMeasurements.length ? liveMeasurements : measurements;
  const primaryTwin = data?.twins?.[0];
  const acceptedRate = summary?.traces_total ? `${((summary.accepted / summary.traces_total) * 100).toFixed(1)} %` : "94.8 %";
  return <><PageHeader eyebrow="SUPERVISION DE BOUT EN BOUT" title="Pipeline IoT" subtitle="Une mesure ne met à jour le Twin qu’après contrat, idempotence et validation." actions={<><button className="btn secondary"><Pause/> Mettre en pause</button><button className="btn primary" onClick={() => go("lab")}><Flask/> Tester une mesure</button></>}/>
    <div className="metric-row"><Metric icon={Broadcast} label="Traces reçues" value={summary?.traces_total ?? "—"} sub={data?.isLive ? "Données backend" : "En attente de données"}/><Metric icon={ShieldCheck} label="Taux d’acceptation" value={acceptedRate} sub="Décisions enregistrées" tone="green"/><Metric icon={Clock} label="Doublons arrêtés" value={summary?.duplicates ?? "—"} sub="IdempotencyGuard" tone="blue"/><Metric icon={Cube} label="Twins synchronisés" value={summary ? `${summary.twins_online} / ${summary.twins_total}` : "—"} sub="État fiable courant" tone="purple"/></div>
    <OperationalFlowMap go={go} summary={summary} isLive={data?.isLive} />
    <div className="content-grid two-thirds"><section className="panel"><div className="panel-head"><div><span className="section-kicker">INGESTION EN TEMPS RÉEL</span><span className="live-dot">Flux actif</span></div><button className="text-btn" onClick={() => go("flow-detail")}>Voir la traçabilité <CaretRight/></button></div><MeasurementTable measurements={displayedMeasurements} go={go}/></section>
      <section className="panel twin-preview"><div className="panel-head"><span className="section-kicker">IMPACT SUR LE TWIN</span><Badge>HEALTH · {primaryTwin?.health_status?.toUpperCase() || "NORMAL"}</Badge></div><div className="twin-status-line"><span>Cycle de vie <b>{primaryTwin?.lifecycle_status?.toUpperCase() || "ACTIVE"}</b></span><span>Connectivité <b className="green-text">{primaryTwin?.connectivity_status?.toUpperCase() || "ONLINE"}</b></span><span>Dernière mesure fiable <b>{primaryTwin?.last_reliable_measurement_at ? new Date(primaryTwin.last_reliable_measurement_at).toLocaleTimeString("fr-FR") : "—"}</b></span></div><HivePreview/><div className="sensor-pills"><span>TEMP <b>{primaryTwin?.metrics?.find((metric) => metric.name === "temperature_c")?.value ?? "—"}°</b></span><span>HUM <b>{primaryTwin?.metrics?.find((metric) => metric.name === "humidity_pct")?.value ?? "—"}%</b></span><span>POIDS <b>{primaryTwin?.metrics?.find((metric) => metric.name === "weight_kg")?.value ?? "—"}kg</b></span></div><button className="btn full secondary" onClick={() => openTwin?.(primaryTwin?.hive_id) || go("twin")}><Eye/> Ouvrir le Digital Twin</button></section>
    </div></>;
}
