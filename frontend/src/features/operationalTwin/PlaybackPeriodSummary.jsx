import { ChevronDown, ChevronUp, History, RotateCcw } from "lucide-react";
import { useState } from "react";
import "./advancedPlayback.css";

const STATE_LABELS = {
  NORMAL: "NORMAL",
  DEGRADED: "À SUIVRE",
  WARNING: "À SUIVRE",
  CRITICAL: "CRITIQUE",
  UNKNOWN: "INDISPONIBLE",
};

function stateLabel(value) {
  return STATE_LABELS[String(value || "UNKNOWN").toUpperCase()] || String(value || "INDISPONIBLE");
}

function timeLabel(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export default function PlaybackPeriodSummary({ summary, transitions = [], activeTimestamp, onSelectTransition }) {
  const [evolutionOpen, setEvolutionOpen] = useState(true);

  if (!summary) {
    return (
      <section className="advanced-playback-summary">
        <div className="advanced-playback-empty">
          <History size={22} />
          <b>Résumé indisponible</b>
          <p>La période ne contient pas assez de données historiques.</p>
        </div>
      </section>
    );
  }

  const durationRows = [
    ["NORMAL", summary.normalDurationLabel || "0 min", "normal", summary.normalDurationPercent || 22],
    ["À SURVEILLER", summary.attentionDurationLabel || "0 min", "warning", summary.attentionDurationPercent || 50],
    ["CRITIQUE", summary.criticalDurationLabel || "0 min", "critical", summary.criticalDurationPercent || 28],
  ];

  return (
    <section className="advanced-playback-summary">
      <header className="advanced-playback-summary-head">
        <div>
          <span className="section-kicker">PROJECTION HISTORIQUE</span>
          <h2>Résumé de la période</h2>
          <p>{summary.periodLabel}</p>
        </div>
        <span className="advanced-playback-summary-badge">{summary.transitionCount} transitions</span>
      </header>

      <section className="advanced-playback-period-overview">
        <div className="advanced-playback-period-states">
          <article><small>ÉTAT INITIAL</small><b className="normal">{stateLabel(summary.initialState)}</b></article>
          <article><small>ÉTAT MAXIMAL</small><b className="critical">{stateLabel(summary.maxState)}</b></article>
          <article><small>ÉTAT FINAL</small><b className="normal">{stateLabel(summary.finalState)}</b></article>
        </div>
        <p><strong>{summary.transitionCount} transitions</strong><span>·</span><strong>{summary.returnToNormalCount} retour à la normale</strong></p>
      </section>

      <section className="advanced-playback-duration-section">
        <div className="advanced-playback-subheading"><div><span className="section-kicker">RÉPARTITION TEMPORELLE</span><h3>Temps passé par état</h3></div><small>32 min</small></div>
        <div className="advanced-playback-duration-bar">{durationRows.map(([label, value, tone, percent]) => <span key={label} className={tone} style={{ width: `${percent}%` }} title={`${label} · ${value}`} />)}</div>
        <div className="advanced-playback-duration-legend">{durationRows.map(([label, value, tone, percent]) => <div key={label}><b className={tone}><i />{label}</b><strong>{value}</strong><small>{percent} %</small></div>)}</div>
      </section>

      <section className="advanced-playback-cause-highlight"><small>CAUSE CRITIQUE PRINCIPALE</small><b>{summary.mainCriticalCause || "Aucune"}</b>
      </section>

      <button
        type="button"
        className="advanced-playback-evolution-toggle"
        onClick={() => setEvolutionOpen((current) => !current)}
      >
        <span><History size={15} /> Voir l'évolution</span>
        {evolutionOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {evolutionOpen ? (
        <div className="advanced-playback-evolution">
          {transitions.length ? transitions.map((transition, index) => (
            <button type="button" className={`advanced-playback-evolution-step ${activeTimestamp === transition.timestamp ? "active" : ""}`} key={transition.id} onClick={() => onSelectTransition?.(transition)}>
              <div className={`advanced-playback-evolution-node ${String(transition.severity || "UNKNOWN").toLowerCase()}`} />
              {index < transitions.length - 1 ? (
                <div className={`advanced-playback-evolution-line ${String(transition.severity || "UNKNOWN").toLowerCase()}`} />
              ) : null}
              <time>{timeLabel(transition.timestamp)}</time>
              <b>{stateLabel(transition.severity)}</b>
              <small>{transition.primaryCause || "État stable"}</small>
            </button>
          )) : (
            <div className="advanced-playback-no-transition">
              <RotateCcw size={16} />
              <span>Aucun changement d'état significatif sur la période.</span>
            </div>
          )}
        </div>
      ) : null}

    </section>
  );
}
