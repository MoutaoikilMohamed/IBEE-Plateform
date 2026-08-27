import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  CheckCircle2,
  CircleAlert,
  Clock3,
  ExternalLink,
  Eye,
  GitBranch,
  LoaderCircle,
  Search,
  ShieldCheck,
  Target,
  X,
} from "lucide-react";

import {
  getOperationalDecision,
  getOperationalDecisions,
  getOperationalDecisionTrace,
} from "../../api/operationalSupervision";
import "./operationalDecisionCenter.css";

const SEVERITY_META = {
  NORMAL: { label: "Normal", tone: "normal" },
  DEGRADED: { label: "À surveiller", tone: "watch" },
  WARNING: { label: "À surveiller", tone: "watch" },
  CRITICAL: { label: "Critique", tone: "critical" },
};

// Bascule locale : false restaure la lecture API initiale.
const operational = false;

const STATIC_OBSERVATIONS = [
  { id: "OBS-2026-000845", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0945", boot: "BOOT-03", sequence: 845, observedAt: "2026-08-27T10:21:15", receivedAt: "2026-08-27T10:21:17", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "CRITICAL", signal: "TENSION", rule: "POWER_VOLTAGE_CRITICAL", reason: "Tension sous le seuil critique", decidedAt: "2026-08-27T10:21:18" }, signals: [["Alimentation principale", "Disponible", "NORMAL"], ["Alimentation secondaire", "Disponible", "NORMAL"], ["Tension d’alimentation", "9,6 V", "CRITICAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000846", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0946", boot: "BOOT-03", sequence: 844, observedAt: "2026-08-27T10:18:00", receivedAt: "2026-08-27T10:22:00", qualification: "INVALIDE", qualificationStep: "COHÉRENCE TEMPORELLE", qualificationCode: "OBSERVATION_OUT_OF_ORDER", qualificationReason: "Observation antérieure à la dernière observation retenue", decision: null, signals: [] },
  { id: "OBS-2026-000847", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0947", boot: "BOOT-03", sequence: 847, observedAt: "2026-08-27T10:24:12", receivedAt: "2026-08-27T10:24:14", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "WARNING", signal: "PORTE", rule: "DOOR_OPEN_WARNING", reason: "Porte ouverte", decidedAt: "2026-08-27T10:24:15" }, signals: [["Porte", "Ouverte", "WARNING"], ["Alimentation principale", "Disponible", "NORMAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000848", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0948", boot: "BOOT-03", sequence: 848, observedAt: "2026-08-27T10:27:03", receivedAt: "2026-08-27T10:27:05", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "NORMAL", signal: "—", rule: "OPERATIONAL_STATE_NORMAL", reason: "Tous les signaux opérationnels sont normaux", decidedAt: "2026-08-27T10:27:06" }, signals: [["Porte", "Fermée", "NORMAL"], ["Alimentation principale", "Disponible", "NORMAL"], ["Alimentation secondaire", "Disponible", "NORMAL"], ["Tension d’alimentation", "12,3 V", "NORMAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000849", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0949", boot: "BOOT-03", sequence: 849, observedAt: "2026-08-27T10:30:10", receivedAt: "2026-08-27T10:30:12", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "CRITICAL", signal: "ALIMENTATIONS", rule: "POWER_BOTH_UNAVAILABLE_CRITICAL", reason: "Aucune alimentation disponible", decidedAt: "2026-08-27T10:30:13" }, signals: [["Alimentation principale", "Indisponible", "CRITICAL"], ["Alimentation secondaire", "Indisponible", "CRITICAL"], ["Tension d’alimentation", "9,2 V", "CRITICAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000850", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0950", boot: "BOOT-03", sequence: 850, observedAt: "2026-08-27T10:33:20", receivedAt: "2026-08-27T10:33:22", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "NORMAL", signal: "—", rule: "OPERATIONAL_STATE_NORMAL", reason: "Tous les signaux opérationnels sont normaux", decidedAt: "2026-08-27T10:33:23" }, signals: [["Porte", "Fermée", "NORMAL"], ["Alimentation principale", "Disponible", "NORMAL"], ["Alimentation secondaire", "Disponible", "NORMAL"], ["Tension d’alimentation", "12,1 V", "NORMAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000851", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0951", boot: "BOOT-03", sequence: 851, observedAt: "2026-08-27T10:36:11", receivedAt: "2026-08-27T10:36:13", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "WARNING", signal: "ALIMENTATION", rule: "BACKUP_POWER_UNAVAILABLE_WARNING", reason: "Alimentation secondaire indisponible", decidedAt: "2026-08-27T10:36:14" }, signals: [["Alimentation principale", "Disponible", "NORMAL"], ["Alimentation secondaire", "Indisponible", "WARNING"], ["Tension d’alimentation", "11,8 V", "WARNING"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000852", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0952", boot: "BOOT-03", sequence: 852, observedAt: "2026-08-27T10:39:04", receivedAt: "2026-08-27T10:39:06", qualification: "QUALIFIÉE", qualificationStep: "ADMISSIBILITÉ", qualificationCode: "QUALIFICATION_OK", qualificationReason: "Observation exploitable", decision: { state: "NORMAL", signal: "—", rule: "OPERATIONAL_STATE_NORMAL", reason: "Tous les signaux opérationnels sont normaux", decidedAt: "2026-08-27T10:39:07" }, signals: [["Porte", "Fermée", "NORMAL"], ["Alimentation principale", "Disponible", "NORMAL"], ["Alimentation secondaire", "Disponible", "NORMAL"], ["Tension d’alimentation", "12,4 V", "NORMAL"], ["Disponibilité", "Récente", "NORMAL"]] },
  { id: "OBS-2026-000853", hive: "Ruche-4A12", source: "ChirpStack", delivery: "LIV-2026-08-27-0953", boot: "BOOT-03", sequence: 853, observedAt: "2026-08-27T10:42:00", receivedAt: "2026-08-27T10:47:00", qualification: "INVALIDE", qualificationStep: "COHÉRENCE TEMPORELLE", qualificationCode: "OUT_OF_ORDER", qualificationReason: "Observation antérieure à la dernière observation retenue", decision: null, signals: [] },
];

function staticDecisionSummary(observation) {
  const severity = observation.decision?.state || "NORMAL";
  return {
    id: observation.id,
    hive_id: 412,
    hive_name: observation.hive,
    global_severity: severity,
    primary_reasons: observation.decision ? [observation.decision.rule] : [],
    evaluated_at: observation.decision?.decidedAt || observation.receivedAt,
    observed_at: observation.observedAt,
    observation,
    local_decisions: Object.fromEntries(observation.signals.map(([domain, state, signalSeverity]) => [domain, { state, severity: signalSeverity }])),
  };
}

function staticDetailFromObservation(observation) {
  const decision = staticDecisionSummary(observation);
  return {
    decision,
    observation,
    rules: observation.signals.map(([domain, state, severity]) => ({ domain, state, severity })),
    qualification: observation.qualification,
  };
}

function normalizedStaticSignals(observation) {
  if (observation.qualification === "INVALIDE") return [];
  const defaults = new Map([
    ["Porte", ["Porte", "Fermée", "NORMAL"]],
    ["Alimentation principale", ["Alimentation principale", "Disponible", "NORMAL"]],
    ["Alimentation secondaire", ["Alimentation secondaire", "Disponible", "NORMAL"]],
    ["Tension d’alimentation", ["Tension d’alimentation", "12,2 V", "NORMAL"]],
    ["Disponibilité", ["Disponibilité de communication", "État dérivé — Récente", "NORMAL"]],
    ["Disponibilité de communication", ["Disponibilité de communication", "État dérivé — Récente", "NORMAL"]],
  ]);
  observation.signals.forEach(([label, state, severity]) => {
    defaults.set(label, [label === "Disponibilité" ? "Disponibilité de communication" : label, label === "Disponibilité" ? `État dérivé — ${state}` : state, severity]);
  });
  return ["Porte", "Alimentation principale", "Alimentation secondaire", "Tension d’alimentation", "Disponibilité de communication"]
    .map((label) => defaults.get(label) || defaults.get("Disponibilité de communication"));
}

function staticProcessingSteps(observation) {
  const names = ["Contrat technique", "Contexte organisationnel", "Unicité source et métier", "Cohérence temporelle", "Admissibilité"];
  const codes = ["CT-VALID", "ORG-OK", "UNIQUE-OK", "TIME-OK", "ADM-OK"];
  const failedIndex = observation.qualification === "INVALIDE" ? 3 : -1;
  const steps = names.slice(0, failedIndex >= 0 ? failedIndex + 1 : names.length).map((label, index) => ({
    step: `STATIC_${index}`,
    label,
    status: index === failedIndex ? "INVALIDE" : "VALIDE",
    occurred_at: index === failedIndex ? observation.receivedAt : null,
    summary: index === failedIndex ? observation.qualificationReason : "Contrôle validé",
    details: { code: index === failedIndex ? observation.qualificationCode : codes[index], reason: index === failedIndex ? observation.qualificationReason : "Contrôle validé et conforme." },
  }));
  steps.push({ step: "STATIC_QUALIFICATION", label: `Résultat de qualification : ${observation.qualification === "QUALIFIÉE" ? "VALIDE" : "INVALIDE"}`, status: observation.qualification === "QUALIFIÉE" ? "VALIDE" : "INVALIDE", occurred_at: observation.qualification === "QUALIFIÉE" ? observation.receivedAt : observation.receivedAt, summary: observation.qualification === "QUALIFIÉE" ? "Observation qualifiée prête pour décision." : observation.qualificationReason, details: { code: observation.qualification === "QUALIFIÉE" ? "QUAL-OK" : observation.qualificationCode, reason: observation.qualificationReason } });
  if (observation.decision) {
    steps.push({ step: "STATIC_DECISION", label: "Décision opérationnelle", status: observation.decision.state, occurred_at: observation.decision.decidedAt, summary: `${severityMeta(observation.decision.state).label} produite et validée.`, details: { global_state: severityMeta(observation.decision.state).label, decided_at: observation.decision.decidedAt, rule: observation.decision.rule, signal: observation.decision.signal, reason: observation.decision.reason } });
  }
  return { staticObservation: observation, decision: staticDecisionSummary(observation), steps };
}

function severityMeta(value) {
  return SEVERITY_META[String(value || "").toUpperCase()] || {
    label: value || "Non précisé",
    tone: "muted",
  };
}

function isWatchSeverity(value) {
  return ["WARNING", "DEGRADED"].includes(String(value || "").toUpperCase());
}

function formatTimestamp(value) {
  if (!value) return "Détail non persisté";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Détail non persisté";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function readableCode(value, fallback = "Aucun détail enregistré") {
  if (!value) return fallback;
  return String(value)
    .replaceAll("_", " ")
    .toLocaleLowerCase("fr")
    .replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase("fr"));
}

function errorMessage(error) {
  return error?.response?.data?.detail || "Les données de décision ne sont pas disponibles pour le moment.";
}

function detailFromDecisionSummary(decision) {
  const locals = decision.local_decisions || {};
  const rules = Object.entries(locals).map(([domain, result]) => ({
    domain,
    label: `Décision locale — ${readableCode(domain)}`,
    rule_code: null,
    version: decision.policy_version || null,
    state: result?.state || null,
    severity: result?.severity || null,
    reason: null,
    evaluated_at: decision.evaluated_at || null,
  }));
  return {
    decision,
    observation: {
      source: null,
      source_event_id: decision.source_event_id || null,
      observed_at: decision.observed_at || null,
      received_at: null,
      correlation_id: null,
      signals: null,
      detail_status: "PARTIAL",
    },
    rules,
    projection: { event_count: 0, projected_at: null, events: [], detail_status: "PARTIAL" },
    availability: {
      correlation_id: false,
      observation_signals: false,
      rule_codes: false,
      local_rule_reasons: false,
      idempotency: false,
      projection_events: false,
    },
  };
}

function traceFromDecisionSummary(decision) {
  return {
    decision,
    partial: true,
    missing_details: [
      "Le backend en cours d’exécution ne propose pas encore l’endpoint de trace détaillée.",
      "Le détail de l’observation, l’idempotence et les événements de projection ne sont pas disponibles dans la synthèse du tableau de bord.",
    ],
    steps: [
      {
        step: "CONSUMPTION",
        label: "Événement consommé",
        status: "DETAIL_NOT_PERSISTED",
        occurred_at: decision.observed_at || null,
        summary: "Étape exécutée par le pipeline ; seule la date d’observation est disponible dans la synthèse.",
        details: {},
      },
      {
        step: "ADAPTATION",
        label: "Adaptation au contrat interne",
        status: "DETAIL_NOT_PERSISTED",
        occurred_at: null,
        summary: "Étape exécutée par l’adaptateur ; détail non disponible dans la synthèse.",
        details: {},
      },
      {
        step: "IDEMPOTENCY",
        label: "Idempotence",
        status: "DETAIL_NOT_PERSISTED",
        occurred_at: null,
        summary: "Le résultat de déduplication n’est pas disponible dans la synthèse.",
        details: {},
      },
      {
        step: "CONTROLS",
        label: "Contrôles de cohérence",
        status: "DETAIL_NOT_PERSISTED",
        occurred_at: null,
        summary: "Les contrôles de temporalité et d’admissibilité sont exécutés avant la décision ; détail non disponible ici.",
        details: {},
      },
      {
        step: "RULES",
        label: "États opérationnels évalués",
        status: "PERSISTED",
        occurred_at: decision.evaluated_at || null,
        summary: `${Object.keys(decision.local_decisions || {}).length} état(s) opérationnel(s) sont disponibles.`,
        details: { rules: Object.entries(decision.local_decisions || {}).map(([domain, result]) => ({ domain, label: `État — ${readableCode(domain)}`, severity: result?.severity, version: decision.policy_version })) },
      },
      {
        step: "DECISION",
        label: "Décision produite",
        status: decision.global_severity || "PERSISTED",
        occurred_at: decision.evaluated_at || null,
        summary: "La décision finale provient de la trace persistée du tableau de bord.",
        details: {
          primary_reasons: decision.primary_reasons || [],
          policy_version: decision.policy_version || null,
        },
      },
      {
        step: "PROJECTION",
        label: "Projection du Digital Shadow",
        status: "DETAIL_NOT_PERSISTED",
        occurred_at: null,
        summary: "La projection suit la décision dans le pipeline ; son événement détaillé n’est pas disponible dans la synthèse.",
        details: {},
      },
    ],
  };
}

function SeverityBadge({ severity }) {
  const meta = severityMeta(severity);
  return <span className={`odc-severity odc-severity--${meta.tone}`}>{meta.label}</span>;
}

function DecisionListItem({ decision, selected, onSelect }) {
  if (operational && decision.observation) {
    const observation = decision.observation;
    return (
      <button type="button" className={`odc-decision-row odc-static-row--${observation.decision?.state?.toLowerCase() || "none"} ${selected ? "is-selected" : ""}`} onClick={onSelect} aria-pressed={selected}>
        <div className="odc-decision-row__heading">
          <div><strong>{observation.hive}</strong><time>{formatTimestamp(observation.observedAt)}</time></div>
          <span className="odc-static-badges"><span className={`odc-status-badge ${observation.qualification === "QUALIFIÉE" ? "is-valid" : "is-invalid"}`}>{observation.qualification}</span>{observation.decision ? <SeverityBadge severity={observation.decision.state} /> : <span className="odc-status-badge is-none">SANS DÉCISION</span>}</span>
        </div>
        <p>ID observation · {observation.id}</p>
        <small>{observation.source} · {observation.delivery} · {observation.boot} / SEQ-{observation.sequence}</small>
      </button>
    );
  }
  const localCount = Object.keys(decision.local_decisions || {}).length;
  const primaryReason = decision.primary_reasons?.[0];

  return (
    <button
      type="button"
      className={`odc-decision-row ${selected ? "is-selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="odc-decision-row__heading">
        <div>
          <strong>{decision.hive_name || "Ruche non résolue"}</strong>
          <time>{formatTimestamp(decision.evaluated_at)}</time>
        </div>
        <SeverityBadge severity={decision.global_severity} />
      </div>
      <p>{readableCode(primaryReason, "Aucune cause principale enregistrée")}</p>
      <small>{localCount} résultat{localCount > 1 ? "s" : ""} de décision enregistré{localCount > 1 ? "s" : ""}</small>
    </button>
  );
}

function DetailFact({ label, value, technical = false }) {
  return (
    <div className="odc-fact">
      <dt>{label}</dt>
      <dd className={technical ? "odc-fact__technical" : ""}>{value || "Détail non persisté"}</dd>
    </div>
  );
}

function DecisionDetail({ detail, loading, error, onOpenTrace, onOpenTwin }) {
  if (loading) {
    return <aside className="odc-detail odc-detail--status"><LoaderCircle className="odc-spin" size={24} /><p>Chargement des éléments de décision…</p></aside>;
  }

  if (error) {
    return <aside className="odc-detail odc-detail--status"><CircleAlert size={24} /><p>{error}</p></aside>;
  }

  if (!detail?.decision) {
    return <aside className="odc-detail odc-detail--status"><ShieldCheck size={24} /><p>Sélectionnez une observation pour consulter ses informations.</p></aside>;
  }

  if (operational && detail.observation) {
    const observation = detail.observation;
    const signalRows = normalizedStaticSignals(observation);
    const signalCounts = signalRows.reduce((counts, [, , severity]) => {
      const key = severity === "CRITICAL" ? "critical" : severity === "WARNING" ? "warning" : "normal";
      counts[key] += 1;
      return counts;
    }, { normal: 0, warning: 0, critical: 0 });
    return (
      <aside className="odc-detail" aria-live="polite">
        <header className="odc-detail__header odc-static-detail-header"><div><span className="odc-eyebrow">DÉTAIL DE L’OBSERVATION</span><h2>{observation.hive}</h2><p>{formatTimestamp(observation.observedAt)} <span className="odc-header-dot">·</span> {observation.source}</p></div><span className={`odc-status-badge ${observation.qualification === "QUALIFIÉE" ? "is-valid" : "is-invalid"}`}>{observation.qualification}</span></header>
        <section className={`odc-detail__section odc-final odc-final--${observation.qualification === "QUALIFIÉE" ? "normal" : "critical"}`}><span className="odc-section-label">Identification</span><div className="odc-static-facts"><span><b>ID observation</b><strong>{observation.id}</strong></span><span><b>Livraison source</b><strong>{observation.delivery}</strong></span><span><b>Boot / Séquence</b><strong>{observation.boot} / SEQ-{observation.sequence}</strong></span><span><b>Source</b><strong>{observation.source}</strong></span><span><b>Date réception</b><strong>{formatTimestamp(observation.receivedAt)}</strong></span></div></section>
        <section className="odc-detail__section odc-signals-section"><div className="odc-section-heading"><span><span className="odc-section-label">Signaux évalués pour cette observation</span><p className="odc-availability-note">Porte, alimentations, tension et disponibilité de communication.</p></span><span className="odc-signal-total">{signalRows.length} signaux</span></div><div className="odc-signal-summary"><span className="is-normal"><i />{signalCounts.normal} normaux</span><span className="is-warning"><i />{signalCounts.warning} à surveiller</span><span className="is-critical"><i />{signalCounts.critical} critiques</span></div><div className="odc-rules-list">{signalRows.length ? signalRows.map(([label, state, severity], index) => <article className={`odc-rule odc-signal-card odc-signal-card--${severity.toLowerCase()}`} key={label}><span className="odc-signal-index">{String(index + 1).padStart(2, "0")}</span><div><strong>{label}</strong><small>{label === "Disponibilité de communication" ? "État dérivé — calculé à partir de la dernière actualisation" : "Signal opérationnel contrôlé"}</small></div><div className="odc-rule__result"><SeverityBadge severity={severity} /><span>{state}</span></div><span className="odc-signal-pulse">{severity === "NORMAL" ? "✓" : "!"}</span></article>) : <p className="odc-empty-signals">Aucun signal exploitable après l’arrêt de la qualification.</p>}</div></section>
        <footer className="odc-detail__actions"><button type="button" className="odc-button odc-button--primary" onClick={onOpenTrace}><GitBranch size={16} />Voir qualification et décision</button><button type="button" className="odc-button odc-button--secondary" onClick={() => onOpenTwin(412)}><ExternalLink size={16} />Voir la ruche</button></footer>
      </aside>
    );
  }

  const { decision, observation, rules = [], projection, availability = {} } = detail;
  const reasons = decision.primary_reasons || [];

  return (
    <aside className="odc-detail" aria-live="polite">
      <header className="odc-detail__header">
        <div>
          <span className="odc-eyebrow">DÉTAIL DE LA DÉCISION</span>
          <h2>{decision.hive_name || "Ruche non résolue"}</h2>
          <p>{formatTimestamp(decision.evaluated_at)}</p>
        </div>
        <SeverityBadge severity={decision.global_severity} />
      </header>

      <section className={`odc-detail__section odc-final odc-final--${severityMeta(decision.global_severity).tone}`}>
        <span className="odc-section-label">Décision finale</span>
        <div className="odc-final__heading"><strong>{severityMeta(decision.global_severity).label}</strong><SeverityBadge severity={decision.global_severity} /></div>
        <p>{reasons.length ? reasons.map((reason) => readableCode(reason)).join(" · ") : "Aucune justification détaillée enregistrée."}</p>
        <small>
          {projection?.event_count
            ? `${projection.event_count} événement${projection.event_count > 1 ? "s" : ""} de projection enregistré${projection.event_count > 1 ? "s" : ""} · ${formatTimestamp(projection.projected_at)}`
            : "Projection associée : détail d’événement non persisté."}
        </small>
      </section>

      <section className="odc-detail__section">
        <span className="odc-section-label">États opérationnels des capteurs</span>
        <p className="odc-availability-note">Interprétations persistées des signaux d’alimentation, de position et de couvercle.</p>
        <div className="odc-rules-list">
          {rules.map((rule) => (
            <article className="odc-rule" key={rule.domain}>
              <div>
                <strong>{rule.domain === "energy" ? "Alimentation" : rule.domain === "position" ? "Position" : rule.domain === "lid" ? "Couvercle" : rule.label}</strong>
                <small>État opérationnel évalué</small>
              </div>
              <div className="odc-rule__result">
                <SeverityBadge severity={rule.severity} />
                <span>{readableCode(rule.state)}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="odc-detail__section odc-path-preview">
        <span className="odc-section-label">Parcours opérationnel</span>
        <ol>
          {["Événement consommé", "Adaptation au contrat interne", "Idempotence", "Contrôles de cohérence", "États évalués", "Décision finale", "Projection du Twin"].map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}
        </ol>
        <button type="button" className="odc-path-preview__button" onClick={onOpenTrace}><GitBranch size={15} />Voir le détail des étapes</button>
      </section>

      <details className="odc-detail__technical">
        <summary>Informations techniques et persistance</summary>
        <dl className="odc-facts-grid">
          <DetailFact label="Décision" value={`#${decision.id}`} technical />
          <DetailFact label="Événement source" value={decision.source_event_id} technical />
          <DetailFact label="Source" value={observation?.source ? readableCode(observation.source) : "Non persistée"} />
          <DetailFact label="Correlation ID" value={availability.correlation_id ? observation?.correlation_id : "Non persisté"} technical />
          <DetailFact label="Politique" value={decision.policy_version} technical />
          <DetailFact label="Reçu à" value={formatTimestamp(observation?.received_at)} />
        </dl>
        <p>Le payload brut et les valeurs capteurs brutes ne sont pas exposés dans cette interface.</p>
      </details>

      <footer className="odc-detail__actions">
        <button type="button" className="odc-button odc-button--primary" onClick={onOpenTrace}><GitBranch size={16} />Voir le parcours de décision</button>
        <button type="button" className="odc-button odc-button--secondary" onClick={() => onOpenTwin(decision.hive_id)} disabled={!decision.hive_id}><ExternalLink size={16} />Voir la ruche</button>
      </footer>
    </aside>
  );
}

function TraceStep({ step, isLast, expanded, onToggle }) {
  const status = String(step.status || "").toUpperCase();
  const statusTone = status.includes("INVALIDE") ? "critical" : status.includes("CRITICAL") ? "critical" : status.includes("WARNING") || status.includes("DEGRADED") ? "watch" : status.includes("PARTIAL") || status.includes("NOT_PERSISTED") ? "partial" : "normal";
  const isDecisionStep = step.step === "STATIC_DECISION";
  const rules = step.details?.rules || [];
  const hasDetails = Object.keys(step.details || {}).length > 0;

  return (
    <li className={`odc-trace-step odc-trace-step--${statusTone}`}>
      <button type="button" className="odc-trace-step__button" onClick={onToggle} aria-expanded={expanded}>
        <span className="odc-trace-step__icon">{isDecisionStep ? <Target size={15} /> : statusTone === "partial" || statusTone === "critical" ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}</span>
        <span className="odc-trace-step__main">
          <strong>{step.label}</strong>
          <small>{step.summary}</small>
          {step.occurred_at && <time>{formatTimestamp(step.occurred_at)}</time>}
        </span>
        <span className="odc-trace-step__status">{readableCode(step.status)}</span>
        {hasDetails && <ChevronDown className={expanded ? "is-open" : ""} size={17} />}
      </button>
      {expanded && hasDetails && (
        <div className="odc-trace-step__details">
          {rules.length > 0 && <div className="odc-trace-rules">{rules.map((rule) => <span key={rule.domain}><b>{rule.rule_code || rule.label}</b><em>{rule.version || "Version non persistée"} · {readableCode(rule.severity)}</em></span>)}</div>}
          {step.details?.primary_reasons?.length > 0 && <p><b>Justification :</b> {step.details.primary_reasons.map((reason) => readableCode(reason)).join(" · ")}</p>}
          {step.details?.code && <p><b>Code :</b> {step.details.code}</p>}
          {step.details?.global_state && <p><b>État global :</b> {step.details.global_state}</p>}
          {step.details?.decided_at && <p><b>Décidée le :</b> {formatTimestamp(step.details.decided_at)}</p>}
          {step.details?.rule && <p><b>Règle :</b> {step.details.rule}</p>}
          {step.details?.reason && <p><b>Motif :</b> {step.details.reason}</p>}
          {step.details?.source && <p><b>Source :</b> {readableCode(step.details.source)}</p>}
          {step.details?.source_event_id && <p><b>Événement source :</b> <code>{step.details.source_event_id}</code></p>}
          {step.details?.correlation_id === null && <p><b>Correlation ID :</b> non persisté</p>}
          {step.details?.duplicate_count !== undefined && <p><b>Doublons constatés :</b> {step.details.duplicate_count}</p>}
          {step.details?.event_types?.length > 0 && <p><b>Événements de projection :</b> {step.details.event_types.map((type) => readableCode(type)).join(" · ")}</p>}
        </div>
      )}
      {!isLast && <span className="odc-trace-step__connector" aria-hidden="true" />}
    </li>
  );
}

function DecisionTraceModal({ trace, loading, error, onClose }) {
  const [expandedSteps, setExpandedSteps] = useState(() => new Set());
  const decision = trace?.decision;

  const toggleStep = (step) => {
    setExpandedSteps((current) => {
      const next = new Set(current);
      if (next.has(step)) next.delete(step);
      else next.add(step);
      return next;
    });
  };

  return (
    <div className="odc-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="odc-modal" role="dialog" aria-modal="true" aria-labelledby="odc-trace-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="odc-modal__header">
          <div><span className="odc-eyebrow">QUALIFICATION ET DÉCISION DE L’OBSERVATION</span><h2 id="odc-trace-title">{decision?.hive_name || "Observation opérationnelle"}</h2><p>{decision ? `${formatTimestamp(decision.evaluated_at)} · ${severityMeta(decision.global_severity).label}` : "Chargement de l’observation…"}</p></div>
          <button type="button" className="odc-icon-button" onClick={onClose} aria-label="Fermer le parcours de décision"><X size={19} /></button>
        </header>
        <div className="odc-modal__body">
          {trace?.staticObservation && <div className="odc-modal-observation-meta"><span><b>Observation ID</b><strong>{trace.staticObservation.id}</strong></span><span><b>Séquence</b><strong>SEQ-{trace.staticObservation.sequence}</strong></span><span><b>Livraison source</b><strong>{trace.staticObservation.delivery}</strong></span><span><b>Date observation</b><strong>{formatTimestamp(trace.staticObservation.observedAt)}</strong></span></div>}
          {loading && <div className="odc-modal__status"><LoaderCircle className="odc-spin" size={24} />Chargement des étapes de traitement…</div>}
          {error && <div className="odc-modal__status odc-modal__status--error"><CircleAlert size={24} />{error}</div>}
          {trace && <>
            {trace.partial && !trace.staticObservation && <div className="odc-trace-partial"><Eye size={16} /><span><b>Informations partielles disponibles</b><small>Seules les étapes dont la preuve est conservée sont détaillées.</small></span></div>}
            <ol className="odc-trace-list">{trace.steps?.map((step, index) => <TraceStep key={step.step} step={step} isLast={index === trace.steps.length - 1} expanded={expandedSteps.has(step.step)} onToggle={() => toggleStep(step.step)} />)}</ol>
            {trace.missing_details?.length > 0 && !trace.staticObservation && <section className="odc-trace-missing"><b>Détails non persistés</b><ul>{trace.missing_details.map((detail) => <li key={detail}>{detail}</li>)}</ul></section>}
          </>}
        </div>
        <footer className="odc-modal__footer"><button type="button" className="odc-button odc-button--secondary" onClick={onClose}>Fermer</button></footer>
      </section>
    </div>
  );
}

export default function OperationalDecisionCenterPage({ openTwin }) {
  const [decisions, setDecisions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [listState, setListState] = useState({ loading: true, error: "" });
  const [detail, setDetail] = useState(null);
  const [detailState, setDetailState] = useState({ loading: false, error: "" });
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [traceOpen, setTraceOpen] = useState(false);
  const [trace, setTrace] = useState(null);
  const [traceState, setTraceState] = useState({ loading: false, error: "" });
  const [usingDashboardFallback, setUsingDashboardFallback] = useState(false);

  useEffect(() => {
    if (operational) {
      const nextDecisions = STATIC_OBSERVATIONS.map(staticDecisionSummary);
      setDecisions(nextDecisions);
      setSelectedId(nextDecisions[0]?.id || null);
      setUsingDashboardFallback(false);
      setListState({ loading: false, error: "" });
      return undefined;
    }
    let active = true;
    getOperationalDecisions({ limit: 250 })
      .then((payload) => {
        if (!active) return;
        const nextDecisions = Array.isArray(payload?.decisions) ? payload.decisions : [];
        setDecisions(nextDecisions);
        setSelectedId((current) => current ?? nextDecisions[0]?.id ?? null);
        setUsingDashboardFallback(payload?.fallback === "dashboard");
        setListState({ loading: false, error: "" });
      })
      .catch((error) => {
        if (active) setListState({ loading: false, error: errorMessage(error) });
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return undefined;
    }
    if (operational) {
      const observation = STATIC_OBSERVATIONS.find((item) => item.id === selectedId);
      setDetail(observation ? staticDetailFromObservation(observation) : null);
      setDetailState({ loading: false, error: "" });
      return undefined;
    }
    let active = true;
    getOperationalDecision(selectedId)
      .then((payload) => {
        if (active) {
          setDetail(payload);
          setDetailState({ loading: false, error: "" });
        }
      })
      .catch((error) => {
        if (!active) return;
        const summary = decisions.find((decision) => decision.id === selectedId);
        if (error?.response?.status === 404 && summary) {
          setDetail(detailFromDecisionSummary(summary));
          setDetailState({ loading: false, error: "" });
          return;
        }
        setDetailState({ loading: false, error: errorMessage(error) });
      });
    return () => { active = false; };
  }, [decisions, selectedId]);

  const visibleDecisions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("fr");
    return decisions.filter((decision) => {
      const observation = decision.observation;
      const matchingSeverity = operational
        ? severityFilter === "ALL"
          || (severityFilter === "QUALIFIED" && observation?.qualification === "QUALIFIÉE")
          || (severityFilter === "INVALID" && observation?.qualification === "INVALIDE")
          || (severityFilter === "WITH_DECISION" && Boolean(observation?.decision))
          || (severityFilter === "WITHOUT_DECISION" && !observation?.decision)
        : severityFilter === "ALL"
          || (severityFilter === "WATCH" && isWatchSeverity(decision.global_severity))
          || decision.global_severity === severityFilter;
      const haystack = [decision.hive_name, decision.source_event_id, decision.policy_version, observation?.id, observation?.delivery, observation?.boot, ...(decision.primary_reasons || [])]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("fr");
      return matchingSeverity && (!normalizedQuery || haystack.includes(normalizedQuery));
    });
  }, [decisions, query, severityFilter]);

  const openTrace = async () => {
    if (!selectedId) return;
    if (operational) {
      const observation = STATIC_OBSERVATIONS.find((item) => item.id === selectedId);
      setTrace(staticProcessingSteps(observation));
      setTraceOpen(true);
      setTraceState({ loading: false, error: "" });
      return;
    }
    setTraceOpen(true);
    setTrace(null);
    setTraceState({ loading: true, error: "" });
    try {
      const payload = await getOperationalDecisionTrace(selectedId);
      setTrace(payload);
      setTraceState({ loading: false, error: "" });
    } catch (error) {
      const summary = decisions.find((decision) => decision.id === selectedId);
      if (error?.response?.status === 404 && summary) {
        setTrace(traceFromDecisionSummary(summary));
        setTraceState({ loading: false, error: "" });
        return;
      }
      setTraceState({ loading: false, error: errorMessage(error) });
    }
  };

  const selectDecision = (decisionId) => {
    setSelectedId(decisionId);
    setDetailState({ loading: false, error: "" });
  };

  const detailLoading = Boolean(
    selectedId
      && detail?.decision?.id !== selectedId
      && !detailState.error,
  );

  return <>
    <header className="odc-page-header">
      <div><span className="odc-eyebrow">SUPERVISION OPÉRATIONNELLE</span><h1>{operational ? "Centre d’observations opérationnelles" : "Centre de décisions opérationnelles"}</h1><p>{operational ? "Qualification des observations et décisions associées" : "Décisions produites et éléments de traitement"}</p></div>
      <div className="odc-readonly"><ShieldCheck size={16} />Lecture seule</div>
    </header>

    <main className="odc-workspace">
        <section className="odc-list-panel" aria-label={operational ? "Liste des observations opérationnelles" : "Liste des décisions opérationnelles"}>
        <header className="odc-list-panel__header"><div><span className="odc-eyebrow">{operational ? "OBSERVATIONS" : "DÉCISIONS"}</span><h2>{operational ? "Observations reçues" : "Décisions persistées"}</h2></div><span>{visibleDecisions.length} affichée{visibleDecisions.length > 1 ? "s" : ""}</span></header>
        {usingDashboardFallback && <p className="odc-fallback-note">Lecture depuis la synthèse persistée du tableau de bord ; le détail complet sera disponible après redémarrage du backend.</p>}
        <div className="odc-filters">
          <label className="odc-search"><Search size={16} /><span className="sr-only">Rechercher une ruche</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une ruche…" /></label>
          <div className="odc-segments" aria-label={operational ? "Filtrer les observations" : "Filtrer les décisions par gravité"}>
            {(operational ? [{ value: "ALL", label: "Toutes" }, { value: "QUALIFIED", label: "Qualifiées" }, { value: "INVALID", label: "Invalides" }, { value: "WITH_DECISION", label: "Avec décision" }, { value: "WITHOUT_DECISION", label: "Sans décision" }] : [{ value: "ALL", label: "Toutes" }, { value: "NORMAL", label: "Normal" }, { value: "WATCH", label: "À surveiller" }, { value: "CRITICAL", label: "Critique" }]).map((filter) => <button type="button" key={filter.value} className={severityFilter === filter.value ? "is-active" : ""} onClick={() => setSeverityFilter(filter.value)}>{filter.label}</button>)}
          </div>
        </div>
        <div className="odc-decision-list">
          {listState.loading && <div className="odc-list-status"><LoaderCircle className="odc-spin" size={22} />Chargement des décisions persistées…</div>}
          {listState.error && <div className="odc-list-status odc-list-status--error"><CircleAlert size={22} />{listState.error}</div>}
          {!listState.loading && !listState.error && visibleDecisions.map((decision) => <DecisionListItem key={decision.id} decision={decision} selected={decision.id === selectedId} onSelect={() => selectDecision(decision.id)} />)}
          {!listState.loading && !listState.error && !visibleDecisions.length && <div className="odc-list-status">Aucune décision ne correspond aux filtres sélectionnés.</div>}
        </div>
      </section>
      <DecisionDetail detail={detail} loading={detailLoading} error={detailState.error} onOpenTrace={openTrace} onOpenTwin={openTwin} />
    </main>

    {traceOpen && <DecisionTraceModal trace={trace} loading={traceState.loading} error={traceState.error} onClose={() => setTraceOpen(false)} />}
  </>;
}
