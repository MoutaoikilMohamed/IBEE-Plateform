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
    return <aside className="odc-detail odc-detail--status"><LoaderCircle className="odc-spin" size={24} /><p>Chargement de la trace de décision…</p></aside>;
  }

  if (error) {
    return <aside className="odc-detail odc-detail--status"><CircleAlert size={24} /><p>{error}</p></aside>;
  }

  if (!detail?.decision) {
    return <aside className="odc-detail odc-detail--status"><ShieldCheck size={24} /><p>Sélectionnez une décision pour consulter les éléments de traçabilité disponibles.</p></aside>;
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
  const statusTone = status.includes("CRITICAL") ? "critical" : status.includes("WARNING") || status.includes("DEGRADED") ? "watch" : status.includes("PARTIAL") || status.includes("NOT_PERSISTED") ? "partial" : "normal";
  const rules = step.details?.rules || [];
  const hasDetails = Object.keys(step.details || {}).length > 0;

  return (
    <li className={`odc-trace-step odc-trace-step--${statusTone}`}>
      <button type="button" className="odc-trace-step__button" onClick={onToggle} aria-expanded={expanded}>
        <span className="odc-trace-step__icon">{statusTone === "partial" ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}</span>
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
          <div><span className="odc-eyebrow">TRACE DU PARCOURS DE DÉCISION</span><h2 id="odc-trace-title">{decision?.hive_name || "Décision opérationnelle"}</h2><p>{decision ? `${formatTimestamp(decision.evaluated_at)} · ${severityMeta(decision.global_severity).label}` : "Chargement de la décision…"}</p></div>
          <button type="button" className="odc-icon-button" onClick={onClose} aria-label="Fermer le parcours de décision"><X size={19} /></button>
        </header>
        <div className="odc-modal__body">
          {loading && <div className="odc-modal__status"><LoaderCircle className="odc-spin" size={24} />Chargement de la trace persistée…</div>}
          {error && <div className="odc-modal__status odc-modal__status--error"><CircleAlert size={24} />{error}</div>}
          {trace && <>
            {trace.partial && <div className="odc-trace-partial"><Eye size={16} /><span><b>Trace partielle disponible</b><small>Seules les étapes dont la preuve est conservée sont détaillées.</small></span></div>}
            <ol className="odc-trace-list">{trace.steps?.map((step, index) => <TraceStep key={step.step} step={step} isLast={index === trace.steps.length - 1} expanded={expandedSteps.has(step.step)} onToggle={() => toggleStep(step.step)} />)}</ol>
            {trace.missing_details?.length > 0 && <section className="odc-trace-missing"><b>Détails non persistés</b><ul>{trace.missing_details.map((detail) => <li key={detail}>{detail}</li>)}</ul></section>}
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
      const matchingSeverity = severityFilter === "ALL"
        || (severityFilter === "WATCH" && isWatchSeverity(decision.global_severity))
        || decision.global_severity === severityFilter;
      const haystack = [decision.hive_name, decision.source_event_id, decision.policy_version, ...(decision.primary_reasons || [])]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("fr");
      return matchingSeverity && (!normalizedQuery || haystack.includes(normalizedQuery));
    });
  }, [decisions, query, severityFilter]);

  const openTrace = async () => {
    if (!selectedId) return;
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
      <div><span className="odc-eyebrow">SUPERVISION OPÉRATIONNELLE</span><h1>Centre de décisions opérationnelles</h1><p>Décisions produites et trace de leur traitement</p></div>
      <div className="odc-readonly"><ShieldCheck size={16} />Lecture seule</div>
    </header>

    <main className="odc-workspace">
      <section className="odc-list-panel" aria-label="Liste des décisions opérationnelles">
        <header className="odc-list-panel__header"><div><span className="odc-eyebrow">DÉCISIONS</span><h2>Décisions persistées</h2></div><span>{visibleDecisions.length} affichée{visibleDecisions.length > 1 ? "s" : ""}</span></header>
        {usingDashboardFallback && <p className="odc-fallback-note">Lecture depuis la synthèse persistée du tableau de bord ; le détail complet sera disponible après redémarrage du backend.</p>}
        <div className="odc-filters">
          <label className="odc-search"><Search size={16} /><span className="sr-only">Rechercher une ruche</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une ruche…" /></label>
          <div className="odc-segments" aria-label="Filtrer les décisions par gravité">
            {[{ value: "ALL", label: "Toutes" }, { value: "NORMAL", label: "Normal" }, { value: "WATCH", label: "À surveiller" }, { value: "CRITICAL", label: "Critique" }].map((filter) => <button type="button" key={filter.value} className={severityFilter === filter.value ? "is-active" : ""} onClick={() => setSeverityFilter(filter.value)}>{filter.label}</button>)}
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
