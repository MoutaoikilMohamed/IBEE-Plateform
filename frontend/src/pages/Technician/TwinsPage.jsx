import { CaretRight, Drop, MapPin, Scales, Thermometer } from "./phosphorShim";
import { Badge, HivePreview, PageHeader } from "./components/UI";
import { twinCards } from "./data";

export default function TwinsPage({ go, data, openTwin }) {
  const liveTwins = data?.twins?.map((twin) => {
    const metric = (name, unit) => {
      const value = twin.metrics?.find((item) => item.name === name)?.value;
      return value == null ? "—" : `${value} ${unit}`;
    };
    return {
      name: twin.hive_name, hiveId: twin.hive_id, health: twin.health_status.toUpperCase(),
      healthTone: twin.health_status === "normal" ? "ok" : twin.health_status === "critical" ? "bad" : "warn",
      connectivity: twin.connectivity_status.toUpperCase(), lifecycle: twin.lifecycle_status.toUpperCase(),
      temp: metric("temperature_c", "°C"), hum: metric("humidity_pct", "%"), weight: metric("weight_kg", "kg"),
      sync: twin.last_reliable_measurement_at ? new Date(twin.last_reliable_measurement_at).toLocaleString("fr-FR") : "—",
    };
  });
  const displayedTwins = liveTwins?.length ? liveTwins : twinCards;
  return <><PageHeader eyebrow="PILIER 3 — PROJECTION OPÉRATIONNELLE" title="Digital Twins" subtitle="Chaque état courant est construit à partir des seules mesures ACCEPTED." actions={<button className="btn secondary"><MapPin/> Voir sur la carte</button>}/><div className="twin-grid">{displayedTwins.map((t)=><button className="twin-card" onClick={() => openTwin?.(t.hiveId) || go("twin")} key={t.name}><div className="twin-thumb"><HivePreview/><Badge tone={t.healthTone}>HEALTH · {t.health}</Badge></div><div className="twin-card-title"><div><small>JUMEAU OPÉRATIONNEL</small><h3>{t.name}</h3></div><CaretRight/></div><div className="twin-statuses"><span>Cycle <b>{t.lifecycle}</b></span><span>Réseau <b className={t.connectivity === "ONLINE" ? "green-text" : "orange-text"}>{t.connectivity}</b></span></div><div className="twin-values"><span><Thermometer/><b>{t.temp}</b></span><span><Drop/><b>{t.hum}</b></span><span><Scales/><b>{t.weight}</b></span></div><div className="twin-sync"><span className={t.connectivity === "OFFLINE" ? "event-dot bad" : t.connectivity === "DELAYED" ? "event-dot warn" : "event-dot ok"}/>Mesure fiable {t.sync}</div></button>)}</div></>;
}
