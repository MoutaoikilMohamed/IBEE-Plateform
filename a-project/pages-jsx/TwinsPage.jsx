import { CaretRight, Drop, MapPin, Scales, Thermometer } from "@phosphor-icons/react";
import { Badge, HivePreview, PageHeader } from "./components/UI";

const twins = [["Ruche 1","Normal","34.2 °C","62 %","41.8 kg","Il y a 8 s"],["Ruche 2","Attention","37.8 °C","71 %","36.2 kg","Il y a 24 s"],["Ruche 3","Normal","32.4 °C","58 %","39.5 kg","Il y a 1 min"],["Ruche 4","Critique","58.4 °C","44 %","28.1 kg","Il y a 3 min"]];
export default function TwinsPage({ go }) {
  return <><PageHeader eyebrow="PILIER 3 — REPRÉSENTATION MÉTIER" title="Digital Twins" subtitle="Surveillez l’état courant de toutes les ruches connectées." actions={<button className="btn secondary"><MapPin/> Voir sur la carte</button>}/><div className="twin-grid">{twins.map((t,i)=><button className="twin-card" onClick={() => go("twin")} key={t[0]}><div className="twin-thumb"><HivePreview/><Badge tone={t[1] === "Normal" ? "ok" : t[1] === "Attention" ? "warn" : "bad"}>{t[1]}</Badge></div><div className="twin-card-title"><div><small>JUMEAU NUMÉRIQUE</small><h3>{t[0]}</h3></div><CaretRight/></div><div className="twin-values"><span><Thermometer/><b>{t[2]}</b></span><span><Drop/><b>{t[3]}</b></span><span><Scales/><b>{t[4]}</b></span></div><div className="twin-sync"><span className={i===3?"event-dot bad":"event-dot ok"}/>Synchronisé {t[5]}</div></button>)}</div></>;
}
