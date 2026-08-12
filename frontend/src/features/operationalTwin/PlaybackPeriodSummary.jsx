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

export default function PlaybackPeriodSummary({ summary, transitions = [] }) {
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

  const facts = [
    ["État initial", stateLabel(summary.initialState)],
    ["État final", stateLabel(summary.finalState)],
    ["État maximal", stateLabel(summary.maxState)],
    ["Transitions", String(summary.transitionCount)],
    ["Temps critique", summary.criticalDurationLabel],
    ["Temps à suivre", summary.attentionDurationLabel],
    ["Retour à la normale", String(summary.returnToNormalCount)],
    ["Cause critique principale", summary.mainCriticalCause || "Aucune"],
  ];

  return (
    <section className="advanced-playback-summary">
      <header className="advanced-playback-summary-head">
        <div>
          <span className="section-kicker">PROJECTION HISTORIQUE</span>
          <h2>Résumé de la période</h2>
          <p>{summary.periodLabel}</p>
        </div>
        <span className="advanced-playback-summary-badge">{summary.observationCount} lectures</span>
      </header>

      <div className="advanced-playback-summary-grid">
        {facts.map(([label, value]) => (
          <article key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </article>
        ))}
      </div>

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
            <div className="advanced-playback-evolution-step" key={transition.id}>
              <div className={`advanced-playback-evolution-node ${String(transition.severity || "UNKNOWN").toLowerCase()}`} />
              {index < transitions.length - 1 ? (
                <div className={`advanced-playback-evolution-line ${String(transition.severity || "UNKNOWN").toLowerCase()}`} />
              ) : null}
              <time>{timeLabel(transition.timestamp)}</time>
              <b>{stateLabel(transition.severity)}</b>
              <small>{transition.primaryCause || "État stable"}</small>
            </div>
          )) : (
            <div className="advanced-playback-no-transition">
              <RotateCcw size={16} />
              <span>Aucun changement d'état significatif sur la période.</span>
            </div>
          )}
        </div>
      ) : null}

      <p className="advanced-playback-summary-note">
        Les durées sont calculées de manière déterministe entre observations successives persistées. La dernière observation ne crée pas de durée artificielle au-delà de la période connue.
      </p>
    </section>
  );
}
