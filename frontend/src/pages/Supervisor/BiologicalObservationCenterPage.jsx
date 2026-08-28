import { useEffect, useMemo, useState } from "react";
import { Activity, ChevronRight, Thermometer } from "lucide-react";

import BiologicalObservationPanel from "../../features/biologicalState/BiologicalObservationPanel";
import "./biologicalObservationCenter.css";

function hiveLabel(hive) {
  return hive?.hive_name || `Ruche ${hive?.hive_id || "—"}`;
}

export default function BiologicalObservationCenterPage({ data, openTwin }) {
  const hives = useMemo(() => data?.twins || [], [data?.twins]);
  const [selectedHiveId, setSelectedHiveId] = useState(null);

  useEffect(() => {
    if (!hives.length) return;
    setSelectedHiveId((current) => hives.some((hive) => hive.hive_id === current) ? current : hives[0].hive_id);
  }, [hives]);

  const selectedHive = hives.find((hive) => hive.hive_id === selectedHiveId) || hives[0];

  return <section className="biological-observation-center">
    <header className="biological-center-header">
      <div><span className="section-kicker">OBSERVATIONS BIOLOGIQUES</span><h1>Centre des capteurs biologiques</h1><p>Consultez les dernières mesures reçues : température, humidité, poids, batterie, porte et niveau sonore.</p></div>
      <span className="biological-center-live"><Activity size={16} /> Mise à jour automatique</span>
    </header>

    <div className="biological-center-layout">
      <aside className="biological-center-list">
        <div className="biological-center-list-head"><div><span className="section-kicker">Ruches</span><strong>Observations disponibles</strong></div><span>{hives.length}</span></div>
        <div className="biological-center-hives">
          {hives.map((hive) => {
            const active = hive.hive_id === selectedHive?.hive_id;
            return <button type="button" key={hive.hive_id} className={active ? "active" : ""} onClick={() => setSelectedHiveId(hive.hive_id)}>
              <span className="biological-center-hive-icon"><Thermometer size={18} /></span>
              <span><strong>{hiveLabel(hive)}</strong><small>{hive.last_biological_observation_id ? "Dernière observation reçue" : "En attente d’observation"}</small></span>
              <ChevronRight size={17} />
            </button>;
          })}
        </div>
      </aside>

      <section className="biological-center-detail">
        <div className="biological-center-detail-head"><div><span className="section-kicker">Ruche sélectionnée</span><h2>{hiveLabel(selectedHive)}</h2></div>{selectedHive && <button type="button" className="biological-center-open-twin" onClick={() => openTwin?.(selectedHive.hive_id)}>Ouvrir la ruche <ChevronRight size={16} /></button>}</div>
        {selectedHive ? <BiologicalObservationPanel hiveId={selectedHive.hive_id} /> : <div className="biological-center-empty">Aucune ruche disponible pour le moment.</div>}
      </section>
    </div>
  </section>;
}
