import { createElement, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import {
  Activity, AlertTriangle, Battery, Clock3, Grid2X2, ListFilter,
  Map, MapPinOff, Radio, RefreshCw, Search, ShieldCheck,
} from "lucide-react";
import { Drop, Scales, Thermometer } from "./phosphorShim";
import { Badge, HivePreview, PageHeader } from "./components/UI";

const statusTone = {
  normal: "ok", fresh: "ok", online: "ok",
  degraded: "warn", stale: "warn", delayed: "warn",
  critical: "bad", unreliable: "bad", offline: "bad",
  unknown: "neutral",
};

const statusLabel = {
  normal: "NORMALE", degraded: "DÉGRADÉE", critical: "CRITIQUE", unknown: "INCONNUE",
  fresh: "FRAIS", stale: "ANCIEN", unreliable: "NON FIABLE",
  online: "EN LIGNE", delayed: "RETARDÉE", offline: "HORS LIGNE",
};

const markerColor = {
  fresh: "#13a55b",
  stale: "#e99a16",
  unreliable: "#e54d4d",
  unknown: "#8b96a3",
};

function relativeAge(seconds) {
  if (seconds == null) return "Aucune mesure fiable";
  if (seconds < 60) return `Il y a ${Math.max(1, Math.round(seconds))} s`;
  if (seconds < 3600) return `Il y a ${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `Il y a ${Math.round(seconds / 3600)} h`;
  return `Il y a ${Math.round(seconds / 86400)} j`;
}

function metric(twin, name) {
  return twin.metrics?.find((item) => item.name === name) || null;
}

function metricValue(twin, name, fallbackUnit) {
  const item = metric(twin, name);
  return item ? `${Number(item.value).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ${item.unit || fallbackUnit}` : "—";
}

function candidateCount(twin, candidates) {
  if (Number.isFinite(twin.pending_candidates)) return twin.pending_candidates;
  return candidates.filter((candidate) => candidate.hive_id === twin.hive_id).length;
}

function priority(twin, candidates) {
  const connectivity = { offline: 500, delayed: 250, unknown: 180, online: 0 }[twin.connectivity_status] || 0;
  const reliability = { unreliable: 400, stale: 200, unknown: 150, fresh: 0 }[twin.reliability_status] || 0;
  const health = { critical: 300, degraded: 120, unknown: 80, normal: 0 }[twin.health_status] || 0;
  return connectivity + reliability + health + candidateCount(twin, candidates) * 40;
}

function FleetKpis({ twins, candidates, summary }) {
  const total = summary?.total ?? twins.length;
  const normal = summary?.health?.normal ?? twins.filter((twin) => twin.health_status === "normal").length;
  const attention = twins.filter((twin) => ["degraded", "critical"].includes(twin.health_status)).length;
  const offline = summary?.connectivity?.offline ?? twins.filter((twin) => twin.connectivity_status === "offline").length;
  const pending = summary?.pending_candidates ?? candidates.length;
  const items = [
    [Grid2X2, "Twins projetés", total, "États opérationnels persistés", "blue"],
    [ShieldCheck, "Santé normale", normal, "Mesures fiables conformes", "green"],
    [Activity, "À surveiller", attention, "Santé dégradée ou critique", "orange"],
    [Radio, "Hors ligne", offline, "Silence supérieur au seuil", "red"],
    [AlertTriangle, "Candidates", pending, "En attente de décision", "purple"],
  ];
  return <div className="twin-fleet-kpis">{items.map(([icon, label, value, hint, tone]) => <div className="twin-fleet-kpi" key={label}>
    <span className={`twin-fleet-kpi-icon ${tone}`}>{createElement(icon, { size: 19 })}</span>
    <span><small>{label}</small><strong>{value}</strong><em>{hint}</em></span>
  </div>)}</div>;
}

function SensorState({ icon, label, value, freshness = "unknown" }) {
  return <span className="twin-sensor-state">
    {createElement(icon, { size: 16 })}<span><small>{label}</small><strong>{value}</strong></span>
    <i className={`freshness-dot ${freshness}`} title={`Fraîcheur : ${statusLabel[freshness] || freshness}`}/>
  </span>;
}

function TwinCard({ twin, candidates, openTwin, go }) {
  const pending = candidateCount(twin, candidates);
  const temp = metric(twin, "temperature_c");
  const hum = metric(twin, "humidity_pct");
  const weight = metric(twin, "weight_kg");
  const battery = metric(twin, "battery_v");
  return <article className="fleet-twin-card">
    <header>
      <div><small>JUMEAU OPÉRATIONNEL</small><h2>{twin.hive_name}</h2><p>{twin.location_name || twin.device_euis?.[0] || "Emplacement non renseigné"}</p></div>
      <Badge tone={statusTone[twin.reliability_status] || "neutral"}>{statusLabel[twin.reliability_status] || "INCONNUE"}</Badge>
    </header>
    <div className="fleet-twin-overview">
      <HivePreview alt={`Projection numérique de ${twin.hive_name}`}/>
      <div className="fleet-twin-statuses">
        <span><small>Santé métier</small><Badge tone={statusTone[twin.health_status] || "neutral"}>{statusLabel[twin.health_status] || twin.health_status}</Badge></span>
        <span><small>Connectivité</small><Badge tone={statusTone[twin.connectivity_status] || "neutral"}>{statusLabel[twin.connectivity_status] || twin.connectivity_status}</Badge></span>
        <span><small>Cycle de vie</small><strong>{twin.lifecycle_status?.toUpperCase()}</strong></span>
      </div>
    </div>
    <div className="twin-sensor-grid">
      <SensorState icon={Thermometer} label="Température" value={metricValue(twin, "temperature_c", "°C")} freshness={temp?.freshness_status}/>
      <SensorState icon={Drop} label="Humidité" value={metricValue(twin, "humidity_pct", "%")} freshness={hum?.freshness_status}/>
      <SensorState icon={Scales} label="Poids" value={metricValue(twin, "weight_kg", "kg")} freshness={weight?.freshness_status}/>
      <SensorState icon={Battery} label="Batterie" value={metricValue(twin, "battery_v", "V")} freshness={battery?.freshness_status}/>
    </div>
    <div className="fleet-twin-proof">
      <span><Clock3 size={14}/><strong>{relativeAge(twin.data_age_seconds)}</strong><small>Dernière mesure ACCEPTED</small></span>
      <button type="button" onClick={() => pending ? go("suspicious") : undefined} className={pending ? "has-candidates" : ""} disabled={!pending}>
        <AlertTriangle size={14}/><strong>{pending}</strong><small>candidate{pending > 1 ? "s" : ""}</small>
      </button>
    </div>
    <footer>
      <button type="button" className="btn secondary" onClick={() => go("flow-detail")}>Dernière trace</button>
      <button type="button" className="btn primary" onClick={() => openTwin?.(twin.hive_id)}>Ouvrir le Twin</button>
    </footer>
  </article>;
}

function TwinFleetMap({ twins, candidates, openTwin }) {
  const located = twins.filter((twin) => twin.gps?.lat != null && twin.gps?.lng != null);
  const center = located.length ? [located[0].gps.lat, located[0].gps.lng] : [31.7917, -7.0926];
  return <section className="twin-map-layout">
    <div className="twin-map-canvas">
      <MapContainer center={center} zoom={located.length ? 10 : 5} scrollWheelZoom>
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        {located.map((twin) => <CircleMarker
          key={twin.hive_id}
          center={[twin.gps.lat, twin.gps.lng]}
          radius={11}
          pathOptions={{ color: "#fff", weight: 3, fillOpacity: 1, fillColor: markerColor[twin.reliability_status] || markerColor.unknown }}
        ><Popup><div className="twin-map-popup">
          <strong>{twin.hive_name}</strong>
          <span>Connectivité : {statusLabel[twin.connectivity_status] || twin.connectivity_status}</span>
          <span>Fiabilité : {statusLabel[twin.reliability_status] || twin.reliability_status}</span>
          <span>{relativeAge(twin.data_age_seconds)}</span>
          <span>Candidates : {candidateCount(twin, candidates)}</span>
          <button type="button" onClick={() => openTwin?.(twin.hive_id)}>Ouvrir le Twin</button>
        </div></Popup></CircleMarker>)}
      </MapContainer>
      {!located.length && <div className="twin-map-empty"><MapPinOff size={34}/><strong>Aucune coordonnée fiable</strong><span>Les marqueurs apparaîtront après réception d’une mesure GPS acceptée.</span></div>}
    </div>
    <aside className="twin-map-list"><div><strong>{located.length} localisée{located.length > 1 ? "s" : ""}</strong><span>sur {twins.length} Twin{twins.length > 1 ? "s" : ""}</span></div>
      {twins.map((twin) => <button type="button" key={twin.hive_id} onClick={() => openTwin?.(twin.hive_id)}>
        <i style={{ background: markerColor[twin.reliability_status] || markerColor.unknown }}/>
        <span><strong>{twin.hive_name}</strong><small>{twin.gps ? `${twin.gps.lat.toFixed(4)}, ${twin.gps.lng.toFixed(4)}` : "GPS indisponible"}</small></span>
        <Badge tone={statusTone[twin.connectivity_status] || "neutral"}>{statusLabel[twin.connectivity_status] || "INCONNUE"}</Badge>
      </button>)}
    </aside>
  </section>;
}

export default function TwinsPage({ go, data, openTwin }) {
  const [query, setQuery] = useState("");
  const [health, setHealth] = useState("all");
  const [reliability, setReliability] = useState("all");
  const [connectivity, setConnectivity] = useState("all");
  const [sort, setSort] = useState("priority");
  const [view, setView] = useState("cards");
  const twins = useMemo(() => data?.twins || [], [data?.twins]);
  const candidates = useMemo(() => data?.candidates || [], [data?.candidates]);

  const visibleTwins = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return twins.filter((twin) => {
      const searchable = [twin.hive_name, twin.location_name, ...(twin.device_euis || [])].filter(Boolean).join(" ").toLowerCase();
      return (!normalized || searchable.includes(normalized))
        && (health === "all" || twin.health_status === health)
        && (reliability === "all" || twin.reliability_status === reliability)
        && (connectivity === "all" || twin.connectivity_status === connectivity);
    }).sort((left, right) => {
      if (sort === "name") return left.hive_name.localeCompare(right.hive_name, "fr");
      if (sort === "recent") return (left.data_age_seconds ?? Infinity) - (right.data_age_seconds ?? Infinity);
      if (sort === "candidates") return candidateCount(right, candidates) - candidateCount(left, candidates);
      return priority(right, candidates) - priority(left, candidates);
    });
  }, [candidates, connectivity, health, query, reliability, sort, twins]);

  return <div className="twin-fleet-page">
    <PageHeader
      eyebrow="PILIER 3 — SUPERVISION DES PROJECTIONS"
      title="Digital Twins"
      subtitle="Santé métier, fraîcheur et connectivité sont calculées séparément à partir des mesures fiables."
      actions={<button type="button" className="btn secondary" onClick={data?.refresh}><RefreshCw size={16}/> Actualiser</button>}
    />
    <FleetKpis twins={twins} candidates={candidates} summary={data?.twinSummary}/>
    <section className="twin-fleet-toolbar" aria-label="Filtres de la flotte">
      <label className="twin-search"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, zone ou deviceEUI"/></label>
      <span className="toolbar-filter-icon"><ListFilter size={16}/></span>
      <select aria-label="Filtrer par santé métier" value={health} onChange={(event) => setHealth(event.target.value)}>
        <option value="all">Toutes les santés</option><option value="normal">Santé normale</option><option value="degraded">Santé dégradée</option><option value="critical">Santé critique</option><option value="unknown">Santé inconnue</option>
      </select>
      <select aria-label="Filtrer par fiabilité" value={reliability} onChange={(event) => setReliability(event.target.value)}>
        <option value="all">Toutes les fraîcheurs</option><option value="fresh">Twin frais</option><option value="stale">Twin ancien</option><option value="unreliable">Twin non fiable</option><option value="unknown">Twin inconnu</option>
      </select>
      <select aria-label="Filtrer par connectivité" value={connectivity} onChange={(event) => setConnectivity(event.target.value)}>
        <option value="all">Toutes les connexions</option><option value="online">En ligne</option><option value="delayed">Retardée</option><option value="offline">Hors ligne</option><option value="unknown">Inconnue</option>
      </select>
      <select aria-label="Trier la flotte" value={sort} onChange={(event) => setSort(event.target.value)}>
        <option value="priority">Priorité opérationnelle</option><option value="recent">Mesure la plus récente</option><option value="candidates">Candidates ouvertes</option><option value="name">Nom de la ruche</option>
      </select>
      <div className="view-segment" aria-label="Mode d’affichage">
        <button type="button" className={view === "cards" ? "active" : ""} onClick={() => setView("cards")} title="Vue cartes"><Grid2X2 size={16}/></button>
        <button type="button" className={view === "map" ? "active" : ""} onClick={() => setView("map")} title="Vue géographique"><Map size={16}/></button>
      </div>
    </section>

    {data?.loading ? <div className="twin-fleet-empty"><RefreshCw className="spin"/><h2>Chargement des projections</h2></div>
      : !twins.length ? <div className="twin-fleet-empty"><ShieldCheck size={38}/><h2>Aucun Digital Twin projeté</h2><p>Un Twin apparaîtra après la première mesure acceptée et associée à une ruche.</p></div>
      : !visibleTwins.length ? <div className="twin-fleet-empty"><Search size={38}/><h2>Aucun résultat</h2><p>Modifiez les filtres ou la recherche.</p></div>
      : view === "map" ? <TwinFleetMap twins={visibleTwins} candidates={candidates} openTwin={openTwin}/>
      : <div className="twin-fleet-grid">{visibleTwins.map((twin) => <TwinCard key={twin.id} twin={twin} candidates={candidates} openTwin={openTwin} go={go}/>)}</div>}
  </div>;
}
