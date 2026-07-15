"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CaretRight, Check, Pulse, ShieldCheck, WarningCircle } from "./phosphorShim";
import { Badge, PageHeader } from "./components/UI";
import { getTechnicianIngestionTrace } from "../../api/technician";

const SUCCESS_STATUSES = new Set([
  "RECEIVED", "PASS", "MAPPED", "NEW", "NOT_APPLICABLE", "RESOLVED",
  "COMMITTED", "UPDATED", "AVAILABLE", "ACCEPTED",
]);
const WARNING_STATUSES = new Set(["WARNING", "SUSPICIOUS"]);
const FAILURE_STATUSES = new Set(["FAILED", "QUARANTINED", "CONFLICT", "REJECTED"]);

function statusTone(status) {
  if (SUCCESS_STATUSES.has(status)) return "ok";
  if (WARNING_STATUSES.has(status)) return "warn";
  if (FAILURE_STATUSES.has(status)) return "bad";
  return "neutral";
}

function nodeTone(status) {
  const tone = statusTone(status);
  return tone === "ok" ? "green" : tone === "warn" ? "orange" : tone;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    fractionalSecondDigits: 3,
  }).format(date);
}

function formatStepTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  }).format(date);
}

function displayValue(value) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  if (Array.isArray(value)) return value.join(" · ") || "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function finalLabel(trace) {
  const value = trace.validation_decision || trace.final_status;
  return value ? value.toUpperCase() : "INCONNU";
}

function twinImpact(trace) {
  if (trace.final_details?.twin_impact === "updated") return "État fiable mis à jour";
  if (trace.final_status === "suspicious") return "État fiable conservé";
  return "Aucun impact Twin";
}

export default function FlowDetailPage({ data, selectedTracePublicId }) {
  const [requestedTrace, setRequestedTrace] = useState(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const loadRequestedTrace = useCallback(async () => {
    if (!selectedTracePublicId) return;
    setTraceLoading(true);
    try {
      setRequestedTrace(await getTechnicianIngestionTrace(selectedTracePublicId));
    } finally {
      setTraceLoading(false);
    }
  }, [selectedTracePublicId]);

  useEffect(() => {
    setRequestedTrace(null);
    loadRequestedTrace();
  }, [loadRequestedTrace]);

  const trace = selectedTracePublicId ? requestedTrace : data?.ingestionTrace;
  const [selectedSequence, setSelectedSequence] = useState(null);
  const [activeTab, setActiveTab] = useState("raw");
  const steps = useMemo(() => trace?.steps || [], [trace?.steps]);
  const selected = steps.find((step) => step.sequence === selectedSequence) || steps[0] || null;

  if (!trace) {
    return <>
      <PageHeader eyebrow="AUDIT DU PIPELINE" title="Traçabilité" subtitle="Parcours structuré des messages IoT réellement traités."/>
      <section className="panel trace-empty-state">
        <Pulse size={32}/><h2>{traceLoading ? "Chargement de la trace" : "Aucune trace d’ingestion disponible"}</h2><p>{traceLoading ? "Lecture de la preuve associée à cette métrique." : "Une trace apparaîtra après le prochain message traité par le nouveau pipeline instrumenté."}</p>
        <button className="btn secondary" onClick={selectedTracePublicId ? loadRequestedTrace : data?.refresh}><Pulse size={16}/> Actualiser</button>
      </section>
    </>;
  }

  const tabPayload = {
    raw: trace.raw_envelope,
    command: trace.command_payload || { status: "Commande non produite" },
    audit: {
      final_status: trace.final_status,
      validation_decision: trace.validation_decision,
      final_details: trace.final_details,
      idempotency: trace.idempotency,
      validation: trace.validation,
      twin_events: trace.twin_events,
    },
  }[activeTab];

  return <>
    <PageHeader
      eyebrow="TRACE D’INGESTION"
      title={`Parcours de la mesure · ${trace.public_id}`}
      subtitle={`${trace.total_duration_ms.toFixed(1)} ms · ${trace.source} via ${trace.ingestion_transport} · ${trace.device_eui || "Device non résolu"}`}
      actions={<button className="btn secondary" onClick={selectedTracePublicId ? loadRequestedTrace : data?.refresh}><Pulse/> Actualiser</button>}
    />
    <div className="flow-layout trace-live-layout">
      <section className="panel flow-trace">
        <div className="panel-head"><div><Badge tone={statusTone(finalLabel(trace))}>{finalLabel(trace)}</Badge><span className="muted-count">{formatDate(trace.started_at)}</span></div><span className="trace-proof-label"><ShieldCheck size={15}/> Preuve persistée</span></div>
        <div className="timeline">
          {steps.map((step, index) => <button
            className={`timeline-event ${selected?.sequence === step.sequence ? "selected" : ""} ${step.status === "SKIPPED" ? "skipped" : ""}`}
            onClick={() => setSelectedSequence(step.sequence)}
            key={step.id || `${step.sequence}-${step.stage}`}
          >
            <span className={`timeline-node ${nodeTone(step.status)}`}>{index === steps.length - 1 && step.status !== "SKIPPED" ? <Check/> : step.sequence}</span>
            <time>{formatStepTime(step.started_at)}</time>
            <span><small>{step.stage.replaceAll("_", " ")}</small><strong>{step.component}</strong><p>{step.details?.message || step.details?.reason || `${step.duration_ms.toFixed(3)} ms`}</p></span>
            <Badge tone={statusTone(step.status)}>{step.status}</Badge><CaretRight/>
          </button>)}
        </div>
      </section>

      <aside className="panel inspector trace-inspector">
        <div className="panel-head"><span className="section-kicker">ÉTAPE SÉLECTIONNÉE</span><Badge tone="neutral">#{selected?.sequence || "—"}</Badge></div>
        {selected && <>
          <div className={`inspector-title ${nodeTone(selected.status)}`}>
            {selected.status === "FAILED" ? <WarningCircle/> : <ShieldCheck/>}
            <div><small>{selected.stage.replaceAll("_", " ")}</small><h3>{selected.component}</h3></div>
            <Badge tone={statusTone(selected.status)}>{selected.status}</Badge>
          </div>
          <div className="inspector-values">
            <span><small>Durée observée</small><strong>{selected.duration_ms.toFixed(3)} ms</strong></span>
            <span><small>Horodatage</small><strong>{formatStepTime(selected.started_at)}</strong></span>
            <span><small>Décision finale</small><strong>{finalLabel(trace)}</strong></span>
            <span><small>Impact Twin</small><strong>{twinImpact(trace)}</strong></span>
          </div>
          <div className="trace-step-facts">
            {Object.entries(selected.details || {}).filter(([key]) => key !== "rule_results").map(([key, value]) => <span key={key}><small>{key.replaceAll("_", " ")}</small><b>{displayValue(value)}</b></span>)}
          </div>
        </>}
        <div className="tabs trace-tabs">
          <button className={activeTab === "raw" ? "active" : ""} onClick={() => setActiveTab("raw")}>Enveloppe brute</button>
          <button className={activeTab === "command" ? "active" : ""} onClick={() => setActiveTab("command")}>Commande</button>
          <button className={activeTab === "audit" ? "active" : ""} onClick={() => setActiveTab("audit")}>Audit</button>
        </div>
        <pre>{JSON.stringify(tabPayload, null, 2)}</pre>
        {selected?.status === "AVAILABLE" && <p className="trace-delivery-note">Le cache SSE a été mis à jour. La livraison à un navigateur n’est pas acquittée par cette trace.</p>}
      </aside>
    </div>
  </>;
}
