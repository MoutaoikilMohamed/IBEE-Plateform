import { Activity, BatteryCharging, Droplets, Scale, Thermometer, Volume2 } from "lucide-react";
import "./biologicalObservationPanel.css";

const DEMO_SNAPSHOTS = [
  { temperature: 34.2, humidity: 62, weight: 41.8, battery: 3.9, sound: 45, doorOpen: false },
  { temperature: 38.5, humidity: 58, weight: 40.9, battery: 3.8, sound: 49, doorOpen: false },
  { temperature: 33.8, humidity: 71, weight: 42.4, battery: 3.2, sound: 52, doorOpen: false },
];

function snapshotFor(hiveId) {
  const seed = String(hiveId || "ibee").split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return DEMO_SNAPSHOTS[seed % DEMO_SNAPSHOTS.length];
}

export default function BiologicalObservationPanel({ hiveId }) {
  const snapshot = snapshotFor(hiveId);
  const metrics = [
    { label: "Temperature", value: `${snapshot.temperature} C`, icon: Thermometer },
    { label: "Humidite", value: `${snapshot.humidity} %`, icon: Droplets },
    { label: "Poids", value: `${snapshot.weight} kg`, icon: Scale },
    { label: "Batterie", value: `${snapshot.battery} V`, icon: BatteryCharging },
    { label: "Porte", value: snapshot.doorOpen ? "Ouverte" : "Fermee", icon: Activity },
    { label: "Niveau sonore", value: `${snapshot.sound} dB`, icon: Volume2 },
  ];

  return <section className="biological-observation-panel">
    <header>
      <div><span>FLUX BIOLOGIQUE SEPARE</span><h2>Apercu biologique de demonstration</h2></div>
      <b>Donnees locales</b>
    </header>
    <div className="biological-observation-grid">
      {metrics.map(({ label, value, icon: Icon }) => <article key={label}>
        <Icon size={18} /><div><small>{label}</small><strong>{value}</strong></div>
      </article>)}
    </div>
    <p>Cette vue illustre le contrat biologique v1.0.0. Les simulations biologiques sont evaluees par le moteur I-BEE, mais ne modifient jamais l'etat operationnel, les incidents ni la projection Twin.</p>
  </section>;
}
