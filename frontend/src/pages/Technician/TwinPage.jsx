"use client";

import { useState } from "react";
import { Broadcast, Cube, Eye, NotePencil, ShieldCheck, SlidersHorizontal, WarningCircle } from "./phosphorShim";
import { Badge, PageHeader, PipelineRibbon, SensorIcon } from "./components/UI";
import HiveTwinScene from "../../features/twin3d/HiveTwinScene";

const sensors = ["TEMP-001", "HUM-001", "WEIGHT-001", "BAT-001", "DOOR-001"];
const sensorMetric = { "TEMP-001": ["temperature_c", "34.2 °C"], "HUM-001": ["humidity_pct", "62 %"], "WEIGHT-001": ["weight_kg", "41.8 kg"], "BAT-001": ["battery_v", "3.9 V"], "DOOR-001": ["door_open", "Fermée"] };

export default function TwinPage({ go, data, selectedHiveId }) {
  const [sensor, setSensor] = useState("TEMP-001");
  const twin = data?.twins?.find((item) => item.hive_id === selectedHiveId) || data?.twins?.[0];
  const name = twin?.hive_name || "Ruche 1";
  const [metricName, fallback] = sensorMetric[sensor];
  const metric = twin?.metrics?.find((item) => item.name === metricName);
  const value = metric ? `${metric.value} ${metric.unit || ""}` : fallback;
  const health = twin?.health_status || "normal";

  return <>
    <PageHeader eyebrow="DIGITAL TWIN OPÉRATIONNEL" title={name} subtitle="État fiable synchronisé à partir de la dernière mesure ACCEPTED." actions={<><button className="btn secondary"><NotePencil /> Ajouter une remarque</button><button className="btn primary" onClick={() => go("simulation")}><SlidersHorizontal /> Simuler</button></>} />
    <PipelineRibbon go={go} />
    <div className="twin-state-grid"><span><small>CYCLE DE VIE</small><b>{twin?.lifecycle_status?.toUpperCase() || "ACTIVE"}</b></span><span><small>CONNECTIVITÉ</small><b className="green-text">{twin?.connectivity_status?.toUpperCase() || "ONLINE"}</b></span><span><small>SANTÉ</small><b className="green-text">{health.toUpperCase()}</b></span><span><small>RÉVISION</small><b>{twin ? `${twin.revision} · ${twin.policy_version}` : "—"}</b></span></div>
    <div className="twin-stage-layout"><section className="twin-stage"><div className="hive-scene"><HiveTwinScene selectedSensor={sensor} health={health} onSelect={setSensor} /><span className="hive-label">{name} · état fiable</span></div><div className="twin-history"><span className="section-kicker">TRANSITIONS DU TWIN</span><div className="history-line"><div><i className="green"><Broadcast /></i><b>Measurement</b><small>Dernière mesure ACCEPTED</small></div><div><i className="green"><ShieldCheck /></i><b>ACCEPTED</b><small>Validation réussie</small></div><div><i className="navy"><Cube /></i><b>Projection mise à jour</b><small>Révision {twin?.revision ?? "—"}</small></div><div><i className="orange"><WarningCircle /></i><b>Candidate isolée</b><small>Le Twin fiable est conservé</small></div></div></div></section>
      <aside className="sensor-inspector"><section className="panel"><div className="sensor-title"><SensorIcon sensor={sensor} /><div><small>MÉTRIQUE FIABLE</small><h2>{sensor}</h2></div><Badge tone={sensor === "WEIGHT-001" ? "warn" : "ok"}>{metric?.freshness_status?.toUpperCase() || "FRESH"}</Badge></div><div className="sensor-value">{value}<small>État issu de la dernière mesure fiable</small></div><div className="mini-chart">{Array.from({ length: 10 }).map((_, index) => <i key={index} />)}</div><div className="sensor-details"><span><small>Décision source</small><Badge>ACCEPTED</Badge></span><span><small>Politique</small><b>{twin?.policy_version || "twin-policy-v1"}</b></span><span><small>Connectivité</small><b>{twin?.connectivity_status?.toUpperCase() || "ONLINE"}</b></span></div><button className="btn full secondary" onClick={() => go("flow-detail")}><Eye /> Voir la ValidationTrace</button></section><section className="panel sensor-list"><div className="panel-head"><span className="section-kicker">MÉTRIQUES COURANTES</span></div>{sensors.map((id) => <button onClick={() => setSensor(id)} className={sensor === id ? "active" : ""} key={id}><SensorIcon sensor={id} /><span><b>{id}</b><small>Dernière valeur fiable</small></span><Badge tone={id === "WEIGHT-001" ? "warn" : "ok"}>{id === "WEIGHT-001" ? "STALE" : "FRESH"}</Badge></button>)}</section></aside>
    </div>
  </>;
}
