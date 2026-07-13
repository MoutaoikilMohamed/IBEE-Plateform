"use client";
import { useState } from "react";
import { Check, CheckCircle, X } from "./phosphorShim";
import { PageHeader, SensorIcon } from "./components/UI";
import { reviewTechnicianCandidate } from "../../api/technician";

const items = [["WEIGHT-001","Ruche 1","41.8 kg","Variation +14.2 kg en 7 min","10:42:10"],["TEMP-002","Ruche 4","58.4 °C","Proche de la limite haute","10:31:44"],["BAT-003","Ruche 7","2.6 V","Batterie faible","09:58:12"]];
function toCandidateItem(candidate) {
  const payload = candidate.command_payload || {};
  const field = [["weight_kg", "WEIGHT-001", "kg"], ["temperature_c", "TEMP-001", "°C"], ["humidity_pct", "HUM-001", "%"], ["battery_v", "BAT-001", "V"]].find(([name]) => payload[name] != null);
  const [name, sensor, unit] = field || ["", "SENSOR", ""];
  const reason = candidate.validation_payload?.rule_results?.find((rule) => !rule.passed)?.message || "Décision SUSPICIOUS à examiner";
  return [sensor, candidate.hive_name, field ? `${payload[name]} ${unit}` : "—", reason, new Date(candidate.observed_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })];
}

export default function SuspiciousPage({ data }) {
  const [resolved,setResolved] = useState([]);
  const [processing, setProcessing] = useState(null);
  const [error, setError] = useState("");
  const candidates = data?.candidates?.length ? data.candidates.map(toCandidateItem) : items;
  const review = async (candidate, index, action) => {
    if (!candidate.id) {
      setResolved((current) => [...current, index]);
      return;
    }
    setProcessing(candidate.id);
    setError("");
    try {
      await reviewTechnicianCandidate(candidate.id, action);
      setResolved((current) => [...current, index]);
      await data.refresh?.();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "La décision n’a pas pu être enregistrée.");
    } finally {
      setProcessing(null);
    }
  };
  const displayedCandidates = data?.candidates?.length ? data.candidates.map((candidate, index) => ({ ...toCandidateItem(candidate), id: candidate.id, index })) : candidates.map((candidate, index) => ({ ...candidate, index }));
  return <><PageHeader eyebrow="OBSERVATION CANDIDATE" title="Mesures suspectes" subtitle="Ces observations sont conservées, mais ne modifient jamais le Twin fiable sans décision explicite."/><div className="review-layout"><section className="panel review-list"><div className="panel-head"><span className="section-kicker">CANDIDATES À TRAITER</span></div>{error && <p className="form-error">{error}</p>}{displayedCandidates.map((x,i) => !resolved.includes(i) && <div className="review-item" key={`${x[0]}-${i}`}><SensorIcon sensor={x[0]}/><div><strong>{x[0]} · {x[1]}</strong><small>{x[3]}</small></div><strong>{x[2]}</strong><time>{x[4]}</time><div><button className="mini-btn reject" disabled={processing === x.id} onClick={() => review(x, i, "quarantine")}><X/> Mettre en quarantaine</button><button className="mini-btn accept" disabled={processing === x.id} onClick={() => review(x, i, "confirm")}><Check/> Confirmer fiable</button></div></div>)}{resolved.length===displayedCandidates.length && <div className="empty-state small"><CheckCircle/><h3>File traitée</h3></div>}</section><aside className="panel review-guide"><span className="section-kicker">AIDE À LA DÉCISION</span><h3>Variation de poids</h3><p>Une hausse rapide peut indiquer une intervention humaine, un capteur perturbé ou une donnée inhabituelle. Le Twin conserve la valeur fiable précédente.</p><div className="guide-stat"><span>Valeur fiable <b>27.6 kg</b></span><span>Candidate <b>41.8 kg</b></span><span>Écart <b className="orange-text">+14.2 kg</b></span></div></aside></div></>;
}
