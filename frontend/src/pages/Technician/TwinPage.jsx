"use client";

import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cube, Eye, ShieldCheck, SlidersHorizontal, WarningCircle } from "./phosphorShim";
import { Badge, PageHeader, PipelineRibbon, SensorIcon } from "./components/UI";
import HiveTwinScene from "../../features/twin3d/HiveTwinScene";
import { getTechnicianTwin } from "../../api/technician";

const METRIC_META = {
  temperature_c: { sensor: "TEMP-001", label: "Température" },
  humidity_pct: { sensor: "HUM-001", label: "Humidité" },
  weight_kg: { sensor: "WEIGHT-001", label: "Poids" },
  sound_level: { sensor: "SOUND-001", label: "Niveau sonore" },
  door_open: { sensor: "DOOR-001", label: "Porte" },
  battery_v: { sensor: "BAT-001", label: "Batterie" },
  gps_lat: { sensor: "GPS-001", label: "Position GPS" },
};

const HEALTH_REASONS = {
  TEMPERATURE_CRITICAL: "Température au-dessus du seuil critique",
  TEMPERATURE_ELEVATED: "Température au-dessus du seuil d’attention",
  HUMIDITY_CRITICAL: "Humidité au-dessus du seuil critique",
  HUMIDITY_ELEVATED: "Humidité au-dessus du seuil d’attention",
  BATTERY_LOW: "Tension de batterie faible",
  SOUND_ELEVATED: "Niveau sonore élevé",
};

function tone(value) {
  const state = String(value || "").toLowerCase();
  if (["accepted", "fresh", "online", "normal"].includes(state)) return "ok";
  if (["suspicious", "candidate", "stale", "delayed", "degraded"].includes(state)) return "warn";
  if (["rejected", "unreliable", "offline", "critical"].includes(state)) return "bad";
  return "neutral";
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}

function formatValue(value, unit, metricName) {
  if (value === null || value === undefined) return "—";
  if (metricName === "door_open") return value ? "Ouverte" : "Fermée";
  const numeric = Number(value);
  const rendered = Number.isFinite(numeric) ? Number.isInteger(numeric) ? numeric : numeric.toFixed(1) : value;
  return `${rendered}${unit && unit !== "boolean" ? ` ${unit}` : ""}`;
}

function eventLabel(event) {
  const labels = {
    TWIN_CREATED: "Twin opérationnel créé",
    METRIC_UPDATED: "Métrique fiable mise à jour",
    HEALTH_STATUS_CHANGED: "Santé métier recalculée",
    CONNECTIVITY_STATUS_CHANGED: "Connectivité modifiée",
    TWIN_RELIABILITY_CHANGED: "Fiabilité temporelle modifiée",
  };
  return labels[event.event_type] || event.event_type.replaceAll("_", " ");
}

function buildChartData(context) {
  const history = (context?.history || []).map((point) => ({
    time: formatDate(point.observed_at),
    accepted: Number(point.value),
  }));
  if (context?.candidate && Number.isFinite(Number(context.candidate.value))) {
    history.push({ time: formatDate(context.candidate.observed_at), candidate: Number(context.candidate.value) });
  }
  return history;
}

export default function TwinPage({ go, data, selectedHiveId, openTrace }) {
  const listTwin = data?.twins?.find((item) => item.hive_id === selectedHiveId) || data?.twins?.[0] || null;
  const hiveId = selectedHiveId || listTwin?.hive_id;
  const [detail, setDetail] = useState(null);
  const [failedHiveId, setFailedHiveId] = useState(null);
  const [sensor, setSensor] = useState(null);

  useEffect(() => {
    let active = true;
    if (!hiveId) return () => { active = false; };
    getTechnicianTwin(hiveId)
      .then((payload) => { if (active) { setDetail(payload); setFailedHiveId(null); } })
      .catch(() => { if (active) setFailedHiveId(hiveId); });
    return () => { active = false; };
  }, [hiveId, data?.twins]);

  const activeDetail = detail?.hive_id === hiveId ? detail : null;
  const twin = activeDetail || listTwin;
  const loading = Boolean(hiveId && !activeDetail && failedHiveId !== hiveId);
  const loadError = failedHiveId === hiveId;
  const contexts = useMemo(() => (activeDetail?.metric_context || [])
    .filter((item) => METRIC_META[item.name])
    .map((item) => ({ ...item, ...METRIC_META[item.name] })), [activeDetail]);

  const selected = contexts.find((item) => item.sensor === sensor) || contexts[0] || null;
  const selectedSensor = selected?.sensor || null;
  const sensorStates = useMemo(() => Object.fromEntries(contexts.map((item) => {
    const state = item.candidate ? "candidate" : item.reliable?.freshness_status || (item.latest_received?.decision === "rejected" ? "rejected" : "unavailable");
    const value = item.candidate?.value ?? item.reliable?.value ?? item.latest_received?.value;
    return [item.sensor, { state, label: `${item.sensor} · ${formatValue(value, item.unit, item.name)} · ${state.toUpperCase()}` }];
  })), [contexts]);
  const chartData = useMemo(() => buildChartData(selected), [selected]);
  const tracePublicId = selected?.reliable?.trace_public_id || selected?.latest_received?.trace_public_id;
  const latestDecision = selected?.latest_received?.decision?.toUpperCase() || selected?.reliable?.decision?.toUpperCase() || "—";
  const healthReasons = activeDetail?.health_explanation?.reason_codes || [];
  const name = twin?.hive_name || "Digital Twin";

  if (!twin && !loading) {
    return <><PageHeader eyebrow="DIGITAL TWIN OPÉRATIONNEL" title="Aucun Twin disponible" subtitle="Une première mesure ACCEPTED créera la projection fiable de la ruche."/><section className="panel twin-empty-detail"><Cube size={34}/><p>Aucun état opérationnel n’a encore été persisté.</p></section></>;
  }

  return <>
    <PageHeader
      eyebrow="DIGITAL TWIN OPÉRATIONNEL"
      title={name}
      subtitle="État fiable synchronisé à partir des seules mesures ACCEPTED."
      actions={<>
        {twin?.pending_candidates > 0 && <button className="btn secondary" onClick={() => go("suspicious")}><WarningCircle /> {twin.pending_candidates} candidate{twin.pending_candidates > 1 ? "s" : ""}</button>}
        <button className="btn primary" onClick={() => go("simulation")}><SlidersHorizontal /> Simuler</button>
      </>}
    />
    {loadError && <div className="twin-load-warning"><WarningCircle/> Le détail n’a pas pu être actualisé; le dernier résumé disponible reste affiché.</div>}
    <PipelineRibbon
      go={go}
      source={selected?.latest_received?.source || "Source IoT"}
      decision={latestDecision}
      rulesLabel={selected?.latest_received?.ruleset_version || "Décision tracée"}
      hiveName={`${name} synchronisée`}
      health={`Santé ${(twin?.health_status || "unknown").toUpperCase()}`}
      onTrace={tracePublicId ? () => openTrace(tracePublicId) : undefined}
    />
    <div className="twin-state-grid operational">
      <span><small>CYCLE DE VIE</small><b>{twin?.lifecycle_status?.toUpperCase() || "—"}</b></span>
      <span><small>CONNECTIVITÉ</small><Badge tone={tone(twin?.connectivity_status)}>{twin?.connectivity_status?.toUpperCase() || "—"}</Badge></span>
      <span><small>SANTÉ MÉTIER</small><Badge tone={tone(twin?.health_status)}>{twin?.health_status?.toUpperCase() || "—"}</Badge></span>
      <span><small>FIABILITÉ TEMPORELLE</small><Badge tone={tone(twin?.reliability_status)}>{twin?.reliability_status?.toUpperCase() || "—"}</Badge></span>
      <button onClick={() => twin?.pending_candidates && go("suspicious")}><small>CANDIDATES OUVERTES</small><b>{twin?.pending_candidates ?? 0}</b></button>
    </div>
    <div className="twin-stage-layout">
      <section className="twin-stage">
        <div className="hive-scene">
          <HiveTwinScene selectedSensor={selectedSensor} health={twin?.health_status} connectivity={twin?.connectivity_status} sensorStates={sensorStates} onSelect={setSensor} />
          <span className="hive-label">{name} · état fiable</span>
          <div className="twin-scene-legend"><span className="fresh">Fiable</span><span className="candidate">Candidate</span><span className="stale">Retardée</span><span className="selected">Sélectionnée</span></div>
        </div>
        <section className="panel twin-evidence-panel">
          <div className="panel-head"><span className="section-kicker">ÉTAT FIABLE ET ÉVÉNEMENT RÉCENT</span><Badge tone={tone(latestDecision)}>{latestDecision}</Badge></div>
          {selected ? <div className="twin-evidence-grid">
            <span><small>Dernière valeur reçue</small><strong>{formatValue(selected.latest_received?.value, selected.unit, selected.name)}</strong><em>{formatDate(selected.latest_received?.observed_at)}</em></span>
            <span><small>Valeur fiable du Twin</small><strong>{formatValue(selected.reliable?.value, selected.unit, selected.name)}</strong><em>{formatDate(selected.reliable?.observed_at)}</em></span>
            <span className={selected.candidate ? "candidate" : ""}><small>Candidate ouverte</small><strong>{formatValue(selected.candidate?.value, selected.unit, selected.name)}</strong><em>{selected.candidate ? "En attente de revue" : "Aucune"}</em></span>
            <span><small>Twin modifié par la dernière réception</small><strong>{latestDecision === "ACCEPTED" ? "OUI" : "NON"}</strong><em>{latestDecision === "ACCEPTED" ? "Projection autorisée" : "État fiable conservé"}</em></span>
          </div> : <p className="twin-no-metric">Aucune métrique fiable ou candidate à examiner.</p>}
        </section>
        <section className="panel twin-event-panel">
          <div className="panel-head"><span className="section-kicker">TRANSITIONS DU TWIN</span><span className="muted-count">Révision {twin?.revision ?? "—"}</span></div>
          {(twin?.events || []).length ? <div className="twin-event-list">{twin.events.slice(0, 6).map((event) => <div key={event.id}><i className={event.event_type.includes("HEALTH") ? "orange" : "green"}><ShieldCheck/></i><span><b>{eventLabel(event)}</b><small>{event.field_name || "État global"} · {formatDate(event.occurred_at)}</small></span><em>{event.new_value || "—"}</em></div>)}</div> : <p className="twin-no-metric">Aucune transition enregistrée pour ce Twin.</p>}
        </section>
      </section>
      <aside className="sensor-inspector">
        <section className="panel">
          <div className="sensor-title"><SensorIcon sensor={selectedSensor || "DEVICE"} /><div><small>MÉTRIQUE FIABLE</small><h2>{selectedSensor || "Aucune métrique"}</h2></div>{selected && <Badge tone={tone(selected.candidate ? "candidate" : selected.reliable?.freshness_status)}>{selected.candidate ? "CANDIDATE" : selected.reliable?.freshness_status?.toUpperCase() || "AUCUNE VALEUR"}</Badge>}</div>
          <div className="sensor-value">{selected ? formatValue(selected.reliable?.value, selected.unit, selected.name) : "—"}<small>Valeur issue de la dernière mesure fiable</small></div>
          <div className="twin-real-chart">
            {chartData.length > 1 ? <ResponsiveContainer width="100%" height={150}><LineChart data={chartData} margin={{ top: 12, right: 10, bottom: 6, left: -20 }}><CartesianGrid stroke="#edf0eb" vertical={false}/><XAxis dataKey="time" tick={{ fontSize: 8 }} minTickGap={24}/><YAxis tick={{ fontSize: 8 }} domain={["auto", "auto"]}/><Tooltip/><Line type="monotone" dataKey="accepted" name="Valeur fiable" stroke="#13a55b" strokeWidth={2} dot={false} connectNulls/>{selected?.candidate && <ReferenceDot x={formatDate(selected.candidate.observed_at)} y={Number(selected.candidate.value)} r={5} fill="#ef9300" stroke="#fff"/>}</LineChart></ResponsiveContainer> : <div className="twin-chart-empty">Historique insuffisant pour tracer une courbe.</div>}
          </div>
          {selected?.candidate && <div className="candidate-reason"><WarningCircle/><span><b>Valeur candidate isolée</b><small>{selected.candidate.reason_codes.length ? selected.candidate.reason_codes.join(" · ") : "Révision technique requise"}</small></span></div>}
          <div className="sensor-details"><span><small>Dernière décision reçue</small><Badge tone={tone(latestDecision)}>{latestDecision}</Badge></span><span><small>Politique</small><b>{twin?.policy_version || "—"}</b></span><span><small>Fraîcheur fiable</small><b>{selected?.reliable?.freshness_status?.toUpperCase() || "—"}</b></span></div>
          <button className="btn full secondary" disabled={!tracePublicId} onClick={() => tracePublicId && openTrace(tracePublicId)}><Eye /> {tracePublicId ? "Voir la ValidationTrace" : "Trace indisponible"}</button>
        </section>
        <section className="panel sensor-list"><div className="panel-head"><span className="section-kicker">CAPTEURS OBSERVÉS</span><span className="muted-count">{contexts.length}</span></div>{contexts.length ? contexts.map((item) => <button onClick={() => setSensor(item.sensor)} className={selectedSensor === item.sensor ? "active" : ""} key={item.sensor}><SensorIcon sensor={item.sensor} /><span><b>{item.sensor}</b><small>{item.label} · {formatValue(item.reliable?.value, item.unit, item.name)}</small></span><Badge tone={tone(item.candidate ? "candidate" : item.reliable?.freshness_status)}>{item.candidate ? "CANDIDATE" : item.reliable?.freshness_status?.toUpperCase() || "SANS ÉTAT"}</Badge></button>) : <p className="twin-no-metric">Aucun capteur projeté.</p>}</section>
        <section className="panel twin-health-proof"><div className="panel-head"><span className="section-kicker">EXPLICATION DE LA SANTÉ</span><Badge tone={tone(twin?.health_status)}>{twin?.health_status?.toUpperCase() || "—"}</Badge></div><p>Politique déterministe <b>{activeDetail?.health_explanation?.policy_version || twin?.policy_version || "—"}</b></p>{healthReasons.length ? <ul>{healthReasons.map((reason) => <li key={reason}>{HEALTH_REASONS[reason] || reason}</li>)}</ul> : <div className="health-ok-proof"><ShieldCheck/><span><b>Aucune violation métier active</b><small>Calcul effectué uniquement avec les métriques fiables.</small></span></div>}</section>
      </aside>
    </div>
  </>;
}
