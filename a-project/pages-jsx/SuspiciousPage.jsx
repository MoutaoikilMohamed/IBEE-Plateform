"use client";
import { useState } from "react";
import { Check, CheckCircle, X } from "@phosphor-icons/react";
import { PageHeader, SensorIcon } from "./components/UI";

const items = [["WEIGHT-001","Ruche 1","41.8 kg","Variation +14.2 kg en 7 min","10:42:10"],["TEMP-002","Ruche 4","58.4 °C","Proche de la limite haute","10:31:44"],["BAT-003","Ruche 7","2.6 V","Batterie faible","09:58:12"]];
export default function SuspiciousPage() {
  const [resolved,setResolved] = useState([]);
  return <><PageHeader eyebrow="REVUE HUMAINE" title="Mesures suspectes" subtitle="Confirmez ou rejetez les données nécessitant une décision humaine."/><div className="review-layout"><section className="panel review-list"><div className="panel-head"><span className="section-kicker">À TRAITER</span></div>{items.map((x,i) => !resolved.includes(i) && <div className="review-item" key={x[0]}><SensorIcon sensor={x[0]}/><div><strong>{x[0]} · {x[1]}</strong><small>{x[3]}</small></div><strong>{x[2]}</strong><time>{x[4]}</time><div><button className="mini-btn reject" onClick={() => setResolved([...resolved,i])}><X/> Rejeter</button><button className="mini-btn accept" onClick={() => setResolved([...resolved,i])}><Check/> Accepter</button></div></div>)}{resolved.length===items.length && <div className="empty-state small"><CheckCircle/><h3>File traitée</h3></div>}</section><aside className="panel review-guide"><span className="section-kicker">AIDE À LA DÉCISION</span><h3>Variation de poids</h3><p>Une hausse rapide peut indiquer l’ajout d’une hausse, une intervention humaine ou une mesure incorrecte.</p><div className="guide-stat"><span>Valeur précédente <b>27.6 kg</b></span><span>Nouvelle valeur <b>41.8 kg</b></span><span>Écart <b className="orange-text">+14.2 kg</b></span></div></aside></div></>;
}
