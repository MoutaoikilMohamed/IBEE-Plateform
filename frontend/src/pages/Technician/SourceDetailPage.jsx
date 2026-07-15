import { Broadcast, CaretRight, Clock, Flask, Gear, Pulse, ShieldCheck, WarningCircle } from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";

const metricLabels = {
  temperature_c: ["TEMP", "°C"],
  humidity_pct: ["HUM", "%"],
  weight_kg: ["WEIGHT", "kg"],
  battery_v: ["BAT", "V"],
  sound_level: ["SOUND", "Hz"],
};

function formatMoment(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatAge(value) {
  if (!value) return "Aucune trace reçue";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `Dernière trace il y a ${seconds} s`;
  if (seconds < 3600) return `Dernière trace il y a ${Math.round(seconds / 60)} min`;
  return `Dernière trace il y a ${Math.round(seconds / 3600)} h`;
}

function traceValue(trace) {
  const payload = trace.command_payload || {};
  const entry = Object.entries(metricLabels).find(([field]) => payload[field] != null);
  if (!entry) return ["UPLINK", "—"];
  const [field, [sensor, unit]] = entry;
  return [sensor, `${payload[field]} ${unit}`];
}

function decisionTone(decision) {
  if (decision === "ACCEPTED") return "ok";
  if (decision === "SUSPICIOUS") return "warn";
  if (decision === "REJECTED") return "bad";
  return "neutral";
}

export default function SourceDetailPage({ go, data, openMapping }) {
  const sourceHealth = data?.sourceHealth;
  const source = sourceHealth?.source;
  const status = sourceHealth?.status;
  const health = sourceHealth?.health_24h;
  const recentActivity = sourceHealth?.recent_activity || [];
  const bars = health?.hourly_traces || [];
  const maxBucket = Math.max(...bars.map((bucket) => bucket.count), 1);
  const connected = Boolean(status?.is_connected);

  return <><PageHeader eyebrow="SOURCE IOT" title={source?.name || "ChirpStack EU868"} subtitle="Supervision d'une source d'ingestion, de son adapter et de ses décisions." actions={<><button type="button" className="btn secondary" onClick={() => openMapping?.("chirpstack")}><Gear/> Voir l'adapter</button><button type="button" className="btn primary" onClick={() => go("lab")}><Flask/> Envoyer un test</button></>}/>
    <div className={`status-banner ${connected ? "success" : "neutral"}`}><Broadcast/><div><strong>{connected ? "Source active" : "Source sans activité récente"}</strong><span>{formatAge(status?.last_received_at)}{status?.last_transport ? ` · ${status.last_transport}` : ""}</span></div><Badge tone={connected ? "ok" : "neutral"}>{connected ? "CONNECTÉE" : "À SURVEILLER"}</Badge></div>

    <div className="metric-row source-kpis"><Metric icon={Pulse} label="Traces décidées (24 h)" value={health?.traces_total ?? "—"} sub="ValidationTrace · ChirpStack" tone="blue"/><Metric icon={Clock} label="Latence de traitement" value={health?.average_processing_latency_ms != null ? `${health.average_processing_latency_ms} ms` : "—"} sub="Réception vers décision" tone="green"/><Metric icon={WarningCircle} label="Candidates (24 h)" value={health?.suspicious ?? "—"} sub="À examiner par un technicien"/><Metric icon={ShieldCheck} label="Rejets (24 h)" value={health?.rejected ?? "—"} sub="Qualité ou règles bloquantes" tone="purple"/></div>

    <div className="content-grid detail-grid"><section className="panel"><div className="panel-head"><span className="section-kicker">INFORMATIONS DE CONNEXION</span></div><div className="definition-grid"><div><small>TYPE</small><strong>{source?.type ?? "—"}</strong></div><div><small>TRANSPORT PRINCIPAL</small><strong>{source ? `${source.primary_transport} · ${source.primary_transport_enabled ? "configuré" : "désactivé"}` : "—"}</strong></div><div><small>FALLBACK</small><strong>{source ? `${source.fallback_transport} · ${source.fallback_path}` : "—"}</strong></div><div><small>RÉGION</small><strong>{source?.region ?? "—"}</strong></div><div><small>ADAPTER ASSOCIÉ</small><button type="button" className="inline-link" onClick={() => openMapping?.("chirpstack")}>{source?.adapter ?? "—"}</button></div><div><small>AUTHENTIFICATION</small><strong>{source?.authentication ?? "—"}</strong></div></div></section>
      <section className="panel"><div className="panel-head"><span className="section-kicker">TRACES PAR TRANCHE DE 2 H</span></div>{bars.length > 0 ? <><div className="health-chart source-health-chart">{bars.map((bucket) => <i key={bucket.label} title={`${bucket.label} : ${bucket.count} trace(s)`} style={{ height: bucket.count ? `${Math.max(8, Math.round((bucket.count / maxBucket) * 100))}%` : "0%" }} />)}</div><div className="health-stats"><span><b>{health?.accepted ?? "—"}</b> acceptées</span><span><b>{health?.suspicious ?? "—"}</b> candidates</span><span><b>{health?.rejected ?? "—"}</b> rejetées</span></div></> : <div className="source-empty-chart">Aucune trace ChirpStack sur les dernières 24 h.</div>}</section></div>

    <section className="panel source-pipeline-impact"><div className="panel-head"><span className="section-kicker">IMPACT SUR LE PIPELINE</span><button type="button" className="text-btn" onClick={() => go("flow-detail")}>Voir la traçabilité <CaretRight/></button></div><div className="definition-grid"><div><small>CONTRAT APPLIQUÉ</small><strong>{source?.contract ?? "—"}</strong></div><div><small>DERNIÈRE DÉCISION</small><Badge tone={decisionTone((status?.last_decision || "").toUpperCase())}>{status?.last_decision?.toUpperCase() || "—"}</Badge></div><div><small>DERNIER TRANSPORT OBSERVÉ</small><strong>{status?.last_transport ?? "—"}</strong></div><div><small>IMPACT TWIN</small><strong>{recentActivity[0]?.decision?.toUpperCase() === "ACCEPTED" && recentActivity[0]?.hive_name ? `Ruche ${recentActivity[0].hive_name} mise à jour` : "Aucun impact fiable identifié"}</strong></div></div></section>

    <section className="panel"><div className="panel-head"><span className="section-kicker">ACTIVITÉ RÉCENTE</span><button type="button" className="text-btn" onClick={() => go("flow-detail")}>Ouvrir le journal <CaretRight/></button></div><div className="event-rows">{recentActivity.length === 0 && <div className="source-empty-activity">Aucune activité ChirpStack disponible.</div>}{recentActivity.map((trace) => { const [sensor, value] = traceValue(trace); const decision = trace.decision?.toUpperCase() || "—"; return <button type="button" className="event-row" key={trace.id} onClick={() => go("flow-detail")}><span className={`event-dot ${decisionTone(decision)}`}/><span><strong>Uplink traité · {sensor}</strong><small>{trace.device_eui || "Équipement non résolu"} · {trace.ingestion_transport || "transport inconnu"}</small></span><span>{value}</span><Badge tone={decisionTone(decision)}>{decision}</Badge><time>{formatMoment(trace.created_at)}</time><CaretRight/></button>; })}</div></section>
  </>;
}
