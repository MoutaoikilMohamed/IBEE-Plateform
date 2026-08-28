import {
  ArrowLeft,
  Clock3,
  History,
  Info,
  MessageSquareText,
} from "lucide-react";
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

function dateTimeLabel(value) {
  if (!value) return "Instant indisponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Instant indisponible";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(parsed);
}

function periodLabel(start, end) {
  if (!start || !end) return "Période non disponible";
  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return "Période non disponible";
  const formatter = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${formatter.format(startDate)} → ${formatter.format(endDate)}`;
}

export default function HivePlaybackWorkspace({
  twin,
  operational = false,
  frame,
  frameMeta,
  periodStart,
  periodEnd,
  onBack,
  onOpenMessaging,
  onSelectSignal,
}) {
  const [activeJustification, setActiveJustification] = useState(null);

  if (!frame) {
    return (
      <section className="advanced-playback-left">
        <button type="button" className="advanced-playback-back" onClick={onBack}>
          <ArrowLeft size={16} /> Quitter le Playback
        </button>
        <div className="advanced-playback-empty">
          <History size={22} />
          <b>Aucune observation historique</b>
          <p>La période sélectionnée ne contient aucune lecture persistée exploitable.</p>
        </div>
      </section>
    );
  }

  const severity = String(frame.severity || "UNKNOWN").toLowerCase();

  return (
    <section className="advanced-playback-left">
      <div className="advanced-playback-top-actions">
        <button type="button" className="advanced-playback-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Quitter le Playback</span>
        </button>
      </div>

      <header className="advanced-playback-left-head">
        <div className="advanced-playback-mode-row">
          <span className="advanced-playback-mode-badge">
            <History size={13} /> MODE PLAYBACK
          </span>
          <span>Projection historique</span>
        </div>
        <h2>{twin.hive_name}</h2>
        <p>{periodLabel(periodStart, periodEnd)}</p>
      </header>

      <article className="advanced-playback-instant-card">
        <div className="advanced-playback-instant-time">
          <span><Clock3 size={14} /> INSTANT SÉLECTIONNÉ</span>
          <strong>{dateTimeLabel(frame.timestamp)}</strong>
        </div>
        <span className={`advanced-playback-state-pill ${severity}`}>
          {stateLabel(frame.severity)}
        </span>
      </article>

      <div className="advanced-playback-fact-grid">
        <article>
          <small>État</small>
          <b>{stateLabel(frame.severity)}</b>
        </article>
        <article>
          <small>Cause principale</small>
          <b>{frame.primaryCause || "Aucune raison"}</b>
        </article>
        <article>
          <small>Transition</small>
          <b>{frameMeta?.transitionLabel || "Début de période"}</b>
        </article>
        <article>
          <small>Durée de cet état</small>
          <b>{frameMeta?.durationLabel || "Non bornée"}</b>
        </article>
      </div>

      <section className="advanced-playback-signals">
        <div className="advanced-playback-section-title">
          <div>
            <span className="section-kicker">SNAPSHOT HISTORIQUE</span>
            <h3>Signaux à cet instant</h3>
          </div>
          <Info size={15} />
        </div>

        <div className="advanced-playback-signal-list">
          {(frame.signals || []).map((signal) => {
            const isCriticalVoltage = signal.signal_type === "POWER_VOLTAGE"
              && String(signal.local_severity || "").toUpperCase() === "CRITICAL";
            const isUnavailableBackup = signal.signal_type === "BACKUP_POWER_AVAILABLE"
              && /indisponible/i.test(String(signal.renderedValue || ""));
            const justificationType = isCriticalVoltage
              ? "voltage"
              : isUnavailableBackup
                ? "backup"
                : null;

            return (
              <div className={`advanced-playback-signal-wrap ${String(signal.local_severity || "NORMAL").toLowerCase()}`} key={signal.signal_type}>
                <button
                  type="button"
                  className={`advanced-playback-signal ${String(signal.local_severity || "NORMAL").toLowerCase()}`}
                  onClick={() => onSelectSignal?.(signal.signal_type)}
                >
                  <span className="advanced-playback-signal-dot" />
                  <span>
                    <small>{signal.label}</small>
                    <b>{signal.renderedValue}</b>
                  </span>
                  <em>{stateLabel(signal.local_severity)}</em>
                </button>

                {justificationType ? (
                  <div className="advanced-playback-voltage-reason">
                    <button
                      type="button"
                      aria-expanded={activeJustification === justificationType}
                      onClick={() => setActiveJustification((active) => active === justificationType ? null : justificationType)}
                    >
                      Justification
                    </button>
                    {activeJustification === justificationType ? (
                      <aside role="status">
                        {justificationType === "voltage" ? <>
                          <b>Tension {signal.renderedValue}</b>
                          <span>Justification : tension inférieure au seuil minimal admissible ; état critique.</span>
                          <strong>État : critique</strong>
                        </> : <>
                          <b>Alimentation secondaire indisponible</b>
                          <span>Justification : alimentation de secours non disponible ; la ruche reste alimentée par la source principale.</span>
                          <strong>État : à surveiller</strong>
                        </>}
                      </aside>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {!operational ? <>
        <button
          type="button"
          className="advanced-playback-message-action"
          onClick={onOpenMessaging}
        >
          <MessageSquareText size={15} />
          <span>Messagerie contextuelle</span>
        </button>

        <div className="advanced-playback-collaboration-note">
          <MessageSquareText size={15} />
          <div>
            <b>Contexte partageable</b>
            <span>
              Ouvrez les échanges sans quitter le Playback : la timeline reste active et ses transitions peuvent être glissées dans un message.
            </span>
          </div>
        </div>
      </> : null}

    </section>
  );
}
