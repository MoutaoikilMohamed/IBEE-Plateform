import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X,
} from "lucide-react";
import "./advancedPlayback.css";

const DND_TYPE = "application/x-ibee-context";

const STATE_LABELS = {
  NORMAL: "NORMAL",
  DEGRADED: "À SUIVRE",
  WARNING: "À SUIVRE",
  CRITICAL: "CRITIQUE",
  UNKNOWN: "INDISPONIBLE",
};

function stateLabel(value) {
  const normalized = String(value || "UNKNOWN").toUpperCase();
  return STATE_LABELS[normalized] || normalized.replaceAll("_", " ");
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

function playbackDragContext(transition) {
  const previous = transition.previousSeverity
    ? stateLabel(transition.previousSeverity)
    : null;
  const current = stateLabel(transition.severity);

  return {
    type: "PLAYBACK_STATE",
    label: transition.title || current,
    state: transition.severity || "UNKNOWN",
    captured_at: transition.timestamp || null,
    payload: {
      frame_id: transition.id,
      title: transition.title,
      detail: transition.detail,
      cause: transition.primaryCause,
      transition: previous ? `${previous} → ${current}` : "Début de période",
      severity: transition.severity,
      signals: (transition.signals || []).map((signal) => ({
        signal_type: signal.signal_type,
        label: signal.label,
        value: signal.renderedValue,
        severity: signal.local_severity,
      })),
    },
  };
}

export default function AdvancedReplayConsole({
  frames,
  transitions,
  index,
  playing,
  speed,
  period,
  onIndex,
  onPlaying,
  onSpeed,
  onPeriodChange,
  onClose,
}) {
  const frame = frames[index];
  if (!frame) return null;

  const previous = () => {
    onPlaying(false);
    onIndex(Math.max(0, index - 1));
  };

  const next = () => {
    onPlaying(false);
    onIndex(Math.min(frames.length - 1, index + 1));
  };

  const progress = frames.length > 1 ? (index / (frames.length - 1)) * 100 : 0;

  return (
    <section className="advanced-replay-console">
      <header className="advanced-replay-console-head">
        <div className="advanced-replay-console-title">
          <span className="advanced-playback-mode-badge">MODE PLAYBACK</span>
          <div>
            <b>Projection historique</b>
            <small>{timeLabel(frame.timestamp)} · lecture {index + 1}/{frames.length}</small>
          </div>
        </div>

        <div className="advanced-replay-controls">
          <button type="button" onClick={previous} disabled={index === 0} title="Observation précédente">
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="play" onClick={() => onPlaying(!playing)} title={playing ? "Pause" : "Lire"}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button type="button" onClick={next} disabled={index === frames.length - 1} title="Observation suivante">
            <ChevronRight size={16} />
          </button>

          <label>
            <span>Période</span>
            <select value={period} onChange={(event) => onPeriodChange(event.target.value)}>
              <option value="1H">1 h</option>
              <option value="24H">Aujourd’hui</option>
              <option value="7J">7 jours</option>
              <option value="ALL">Historique</option>
            </select>
          </label>

          <label>
            <span>Vitesse</span>
            <select value={speed} onChange={(event) => onSpeed(Number(event.target.value))}>
              <option value="0.5">0.5×</option>
              <option value="1">1×</option>
              <option value="2">2×</option>
            </select>
          </label>

          <button type="button" className="close" onClick={onClose} title="Quitter le Playback">
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="advanced-replay-track">
        <div className="advanced-replay-base-line" />
        <div className="advanced-replay-progress-line" style={{ width: `${progress}%` }} />
        <span className="advanced-replay-cursor" style={{ left: `${progress}%` }} />

        {(transitions || []).map((transition) => {
          const position = frames.length > 1
            ? (transition.sourceIndex / (frames.length - 1)) * 100
            : 0;
          const active = transition.sourceIndex === index;

          return (
            <button
              type="button"
              key={transition.id}
              className={`advanced-replay-marker ${String(transition.severity || "UNKNOWN").toLowerCase()} ${active ? "active" : ""}`}
              style={{ left: `${position}%` }}
              draggable
              onDragStart={(event) => {
                const context = playbackDragContext(transition);
                event.dataTransfer.effectAllowed = "copy";
                event.dataTransfer.setData(DND_TYPE, JSON.stringify(context));
                event.dataTransfer.setData("text/plain", JSON.stringify(context));
              }}
              onClick={() => {
                onPlaying(false);
                onIndex(transition.sourceIndex);
              }}
              title={`${timeLabel(transition.timestamp)} · ${transition.primaryCause || transition.severity} · Glisser vers la messagerie`}
            >
              <i />
              <time>{timeLabel(transition.timestamp)}</time>
            </button>
          );
        })}
      </div>

      <footer className="advanced-replay-console-foot">
        <span>Les points représentent les changements d'état significatifs.</span>
        <small>Cliquer pour afficher · glisser un point vers la messagerie pour partager cet instant.</small>
      </footer>
    </section>
  );
}
