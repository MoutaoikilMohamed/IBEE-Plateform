"use client";
import { useState } from "react";
import { CaretRight, Check, Play, ShieldCheck, Warning } from "./phosphorShim";
import { flowEvents, payloadExample } from "./data";
import { Badge, PageHeader } from "./components/UI";

export default function FlowDetailPage() {
  const [selected,setSelected] = useState(3);
  const event = flowEvents[selected];
  return <><PageHeader eyebrow="VALIDATION TRACE" title="Flux #UP-20260713-104219" subtitle="425 ms · ChirpStack EU868 · Device 70B3D57ED0045678" actions={<><button className="btn secondary"><Warning/> Créer un incident</button><button className="btn primary"><Play/> Rejouer le payload</button></>}/><div className="flow-layout"><section className="panel flow-trace"><div className="panel-head"><div><Badge>ACCEPTED</Badge><span className="muted-count">13 juillet 2026 à 10:42:19</span></div></div><div className="timeline">{flowEvents.map((item,i)=><button className={`timeline-event ${selected===i?"selected":""}`} onClick={() => setSelected(i)} key={item.title}><span className={`timeline-node ${item.tone}`}>{i===flowEvents.length-1?<Check/>:i+1}</span><time>{item.time}</time><span><small>{item.stage}</small><strong>{item.title}</strong><p>{item.detail}</p></span><Badge tone={item.tone === "orange" ? "warn" : "ok"}>{item.outcome}</Badge><CaretRight/></button>)}</div></section><aside className="panel inspector"><div className="panel-head"><span className="section-kicker">ÉTAPE SÉLECTIONNÉE</span></div><div className={`inspector-title ${event.tone}`}><ShieldCheck/><div><small>{event.stage}</small><h3>{event.title}</h3></div><Badge tone={event.tone === "orange" ? "warn" : "ok"}>{event.outcome}</Badge></div><div className="inspector-values"><span><small>Composant</small><strong>{event.title}</strong></span><span><small>Horodatage</small><strong>{event.time}</strong></span><span><small>Décision finale</small><strong>ACCEPTED</strong></span><span><small>Impact Twin</small><strong>État fiable mis à jour</strong></span></div><div className="tabs"><button className="active">Entrée brute</button><button>Commande</button><button>Trace</button></div><pre>{payloadExample}</pre></aside></div></>;
}
