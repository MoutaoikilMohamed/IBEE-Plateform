import { Broadcast, CloudArrowUp, Database, Radio, WarningCircle, WifiHigh, CaretRight } from "@phosphor-icons/react";
import { sources } from "./data";
import { Badge, Metric, PageHeader } from "./components/UI";

export default function SourcesPage({ go }) {
  return <><PageHeader eyebrow="PILIER 1 — PORTS & ADAPTERS" title="Sources IoT" subtitle="Supervisez les systèmes externes qui alimentent I‑BEE." actions={<button className="btn primary"><CloudArrowUp/> Ajouter une source</button>}/>
    <div className="metric-row"><Metric icon={WifiHigh} label="Connectées" value="2" sub="Sources opérationnelles" tone="green"/><Metric icon={Radio} label="En veille" value="1" sub="Disponible à la demande"/><Metric icon={WarningCircle} label="À configurer" value="1" sub="MQTT externe"/><Metric icon={Database} label="Messages aujourd’hui" value="1 612" sub="+12.4 % vs hier" tone="blue"/></div>
    <section className="panel"><div className="panel-head"><div><span className="section-kicker">CATALOGUE DES SOURCES</span><span className="muted-count">4 sources</span></div><div className="filters"><button className="filter active">Toutes</button><button className="filter">Connectées</button><button className="filter">En erreur</button></div></div><div className="source-list">{sources.map((s,i) => <button className="source-row" key={s.name} onClick={() => go("source-detail")}><span className={`source-logo s${i}`}><Broadcast size={22}/></span><span className="source-main"><strong>{s.name}</strong><small>{s.kind}</small></span><span><small>ADAPTER</small><strong>{s.adapter}</strong></span><span><small>STATUT</small><Badge tone={s.status === "Connectée" ? "ok" : s.status === "En veille" ? "neutral" : "warn"}>{s.status}</Badge></span><span><small>DERNIÈRE ACTIVITÉ</small><strong>{s.last}</strong></span><span><small>MESSAGES / 24H</small><strong>{s.volume}</strong></span><CaretRight/></button>)}</div></section>
  </>;
}
