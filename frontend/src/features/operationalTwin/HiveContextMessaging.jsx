import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ArrowLeft,
  Clock3,
  History,
  MessageSquareText,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";

import {
  getHiveContextMessages,
  sendHiveContextMessage,
} from "../../api/hiveContextMessages";

import useAuthStore from "../../store/useAuthStore";

import "./hiveContextMessaging.css";

const DND_TYPE = "application/x-ibee-context";

const STATE_LABELS = {
  NORMAL: "NORMAL",
  DEGRADED: "À SUIVRE",
  WARNING: "À SUIVRE",
  CRITICAL: "CRITIQUE",
  UNKNOWN: "INDISPONIBLE",
};

function formatDate(value, withDate = true) {
  if (!value) return "Instant non disponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Instant non disponible";

  return new Intl.DateTimeFormat(
    "fr-FR",
    withDate
      ? {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }
      : {
          hour: "2-digit",
          minute: "2-digit",
        },
  ).format(parsed);
}

function roleLabel(role) {
  const normalized = String(role || "").toLowerCase();
  if (normalized === "supervisor") return "Superviseur";
  if (normalized === "user") return "Apiculteur";
  if (normalized === "admin") return "Administration";
  if (normalized === "superuser") return "Supervision";
  return "Utilisateur I-BEE";
}

function authorInitial(author) {
  const value = String(author?.name || roleLabel(author?.role) || "I").trim();
  return value.charAt(0).toUpperCase() || "I";
}

function stateLabel(value) {
  const normalized = String(value || "UNKNOWN").toUpperCase();
  return STATE_LABELS[normalized] || normalized.replaceAll("_", " ");
}

function severityClass(value) {
  const normalized = String(value || "UNKNOWN").toLowerCase();
  if (["critical"].includes(normalized)) return "critical";
  if (["warning", "degraded"].includes(normalized)) return "warning";
  if (["normal"].includes(normalized)) return "normal";
  return "unknown";
}

function contextKey(context) {
  return [
    context.type,
    context.label,
    context.captured_at || "",
    context.payload?.signal_type || "",
    context.payload?.frame_id || "",
  ].join("|");
}

function normalizeContext(context) {
  return {
    type: String(context?.type || "").toUpperCase(),
    label: String(context?.label || "Contexte I-BEE"),
    state: context?.state ? String(context.state) : null,
    captured_at: context?.captured_at || null,
    payload:
      context?.payload && typeof context.payload === "object"
        ? context.payload
        : {},
  };
}

function ContextCard({
  context,
  source = false,
  onAdd,
  onOpen,
  onRemove,
}) {
  const isPlayback = context.type === "PLAYBACK_STATE";
  const severity = context.state || context.payload?.severity || "UNKNOWN";
  const tone = severityClass(severity);

  const primaryValue = isPlayback
    ? context.payload?.cause || context.payload?.primary_cause || context.payload?.detail || "État historique partagé"
    : context.payload?.value || context.payload?.severity || context.state || "Signal partagé";

  const secondaryValue = isPlayback
    ? context.payload?.transition || null
    : null;

  const signals = Array.isArray(context.payload?.signals)
    ? context.payload.signals.slice(0, 3)
    : [];

  const startDrag = (event) => {
    if (!source) return;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(DND_TYPE, JSON.stringify(context));
    event.dataTransfer.setData("text/plain", JSON.stringify(context));
  };

  return (
    <article
      className={`hive-context-card ${source ? "is-source" : ""} ${tone}`}
      draggable={source}
      onDragStart={startDrag}
    >
      <div className="hive-context-card-top">
        <span className="hive-context-card-icon">
          {isPlayback ? <History size={16} /> : <Sparkles size={16} />}
        </span>

        <div className="hive-context-card-heading">
          <small>{isPlayback ? "ÉVÉNEMENT PLAYBACK" : "SIGNAL DE LA RUCHE"}</small>
          <b>{context.label}</b>
        </div>

        <span className={`hive-context-state-pill ${tone}`}>
          {stateLabel(severity)}
        </span>
      </div>

      <div className="hive-context-card-body">
        <strong>{primaryValue}</strong>
        {secondaryValue ? <span>{secondaryValue}</span> : null}
        <time><Clock3 size={12} /> {formatDate(context.captured_at)}</time>
      </div>

      {signals.length ? (
        <div className="hive-context-mini-signals">
          {signals.map((signal) => (
            <span key={signal.signal_type || signal.label}>
              <b>{signal.label || signal.signal_type}</b>
              <small>{signal.value || signal.renderedValue || "—"}</small>
            </span>
          ))}
        </div>
      ) : null}

      <div className="hive-context-card-actions">
        {source ? (
          <>
            <span className="hive-context-drag-hint">Glisser vers le message</span>
            <button
              type="button"
              onClick={() => onAdd?.(context)}
              title="Ajouter à l'échange"
            >
              <Plus size={14} /> Ajouter
            </button>
          </>
        ) : null}

        {!source && onOpen ? (
          <button
            type="button"
            className="context-open"
            onClick={() => onOpen(context)}
          >
            {isPlayback ? "Revenir à cet instant" : "Voir le signal"}
          </button>
        ) : null}

        {!source && onRemove ? (
          <button
            type="button"
            className="remove"
            onClick={() => onRemove(context)}
            title="Retirer"
          >
            <X size={13} />
          </button>
        ) : null}
      </div>
    </article>
  );
}

export default function HiveContextMessaging({
  twin,
  selectedSignal,
  signalCapturedAt,
  replayFrame,
  replayFrameMeta,
  replayOpen,
  onOpenSignal,
  onOpenPlayback,
  onBack,
}) {
  const currentUser = useAuthStore((state) => state.user);

  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [pendingContexts, setPendingContexts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const endRef = useRef(null);

  const signalContext = useMemo(() => {
    if (!selectedSignal) return null;

    return normalizeContext({
      type: "SIGNAL",
      label:
        selectedSignal.label ||
        selectedSignal.signal_type ||
        "Signal",
      state: selectedSignal.local_severity || null,
      captured_at: signalCapturedAt || new Date().toISOString(),
      payload: {
        signal_type: selectedSignal.signal_type,
        value:
          selectedSignal.renderedValue ??
          selectedSignal.current_state ??
          "Indisponible",
        severity: selectedSignal.local_severity || null,
      },
    });
  }, [selectedSignal, signalCapturedAt]);

  const playbackContext = useMemo(() => {
    if (!replayOpen || !replayFrame) return null;

    return normalizeContext({
      type: "PLAYBACK_STATE",
      label: replayFrame.title || "Instant Playback",
      state: replayFrame.severity || null,
      captured_at: replayFrame.timestamp || null,
      payload: {
        frame_id: replayFrame.id,
        title: replayFrame.title,
        detail: replayFrame.detail,
        cause: replayFrame.primaryCause,
        transition: replayFrameMeta?.transitionLabel || null,
        duration: replayFrameMeta?.durationLabel || null,
        severity: replayFrame.severity,
        signals: (replayFrame.signals || []).map((signal) => ({
          signal_type: signal.signal_type,
          label: signal.label,
          value: signal.renderedValue,
          severity: signal.local_severity,
        })),
      },
    });
  }, [replayFrame, replayFrameMeta, replayOpen]);

  const loadMessages = useCallback(
    async ({ silent = false } = {}) => {
      if (!twin?.hive_id) return;
      if (!silent) setLoading(true);

      try {
        const payload = await getHiveContextMessages(twin.hive_id);
        setMessages(payload.items || []);
        setLastSyncedAt(new Date());
        setError("");
      } catch (requestError) {
        setError(
          requestError?.response?.data?.detail ||
            "Les échanges sont momentanément indisponibles.",
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [twin?.hive_id],
  );

  useEffect(() => {
    setMessages([]);
    setLastSyncedAt(null);
    setDraft("");
    setPendingContexts([]);
    void loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    const timer = window.setInterval(
      () => void loadMessages({ silent: true }),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [messages.length]);

  const addContext = (rawContext) => {
    const context = normalizeContext(rawContext);

    setPendingContexts((current) => {
      const key = contextKey(context);
      if (current.some((item) => contextKey(item) === key)) return current;
      return [...current, context].slice(-4);
    });
  };

  const removeContext = (context) => {
    const key = contextKey(context);
    setPendingContexts((current) =>
      current.filter((item) => contextKey(item) !== key),
    );
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);

    const raw =
      event.dataTransfer.getData(DND_TYPE) ||
      event.dataTransfer.getData("text/plain");

    if (!raw) return;

    try {
      addContext(JSON.parse(raw));
    } catch {
      setError("Le contexte glissé n'est pas exploitable.");
    }
  };

  const send = async (event) => {
    event.preventDefault();

    if ((!draft.trim() && !pendingContexts.length) || sending) return;

    setSending(true);

    try {
      const message = await sendHiveContextMessage(twin.hive_id, {
        body: draft.trim(),
        contexts: pendingContexts,
      });

      setMessages((current) =>
        current.some((item) => item.id === message.id)
          ? current
          : [...current, message],
      );

      setDraft("");
      setPendingContexts([]);
      setError("");
    } catch (requestError) {
      setError(
        requestError?.response?.data?.detail ||
          "Le message n'a pas pu être envoyé.",
      );
    } finally {
      setSending(false);
    }
  };

  const openContext = (context) => {
    if (context.type === "SIGNAL") {
      onOpenSignal?.(context.payload?.signal_type);
      return;
    }

    if (context.type === "PLAYBACK_STATE") {
      onOpenPlayback?.(
        context.captured_at,
        context.payload?.frame_id,
      );
    }
  };

  return (
    <section
      className={`hive-context-messaging ${replayOpen ? "with-playback" : ""}`}
      aria-label={`Échanges contextualisés de ${twin.hive_name}`}
    >
      <header className="hive-chat-header">
        <button
          type="button"
          className="hive-chat-back"
          onClick={onBack}
          aria-label={replayOpen ? "Retour au Playback" : "Retour aux outils"}
          title={replayOpen ? "Retour au Playback" : "Retour aux outils"}
        >
          <ArrowLeft size={16} />
        </button>

        <div className="hive-chat-heading">
          <span className="section-kicker">ESPACE CONTEXTUALISÉ</span>
          <h3>Échanges · {twin.hive_name}</h3>

          <div className="hive-chat-participants">
            <span className="participant-avatar supervisor">S</span>
            <span>Superviseur</span>
            <i />
            <span className="participant-avatar beekeeper">A</span>
            <span>Apiculteur</span>
          </div>
          <div className="hive-chat-channel-meta">
            <span>Canal partagé de la ruche</span>
            <b>{lastSyncedAt ? `Synchronisé à ${formatDate(lastSyncedAt, false)}` : "Synchronisation…"}</b>
          </div>
        </div>

        <button
          type="button"
          className="hive-chat-refresh"
          onClick={() => void loadMessages()}
          title="Actualiser"
          aria-label="Actualiser les échanges"
        >
          <RefreshCw size={15} />
        </button>
      </header>

      {replayOpen && replayFrame ? (
        <div className="hive-chat-playback-banner">
          <History size={15} />
          <div>
            <b>Playback actif</b>
            <span>
              {formatDate(replayFrame.timestamp)} · {stateLabel(replayFrame.severity)}
            </span>
          </div>
          <small>La projection historique reste active pendant l'échange.</small>
        </div>
      ) : null}

      <div className="hive-context-sources">
        <div className="hive-context-source-title">
          <div>
            <small>CONTEXTE DISPONIBLE</small>
            <b>Éléments à joindre au message</b>
          </div>
          <span>Glisser ou ajouter</span>
        </div>

        {signalContext ? (
          <ContextCard
            context={signalContext}
            source
            onAdd={addContext}
          />
        ) : null}

        {playbackContext ? (
          <ContextCard
            context={playbackContext}
            source
            onAdd={addContext}
          />
        ) : null}
      </div>

      <div className="hive-context-thread">
        <div className="hive-context-thread-title">
          <div>
            <MessageSquareText size={15} />
            <b>Fil de la ruche</b>
          </div>
          <span>{messages.length} message{messages.length > 1 ? "s" : ""}</span>
        </div>

        {loading ? (
          <p className="hive-context-empty">Chargement des échanges…</p>
        ) : null}

        {!loading && !messages.length ? (
          <p className="hive-context-empty">
            Aucun échange pour cette ruche. Ajoutez un signal ou un instant
            Playback pour démarrer une discussion contextualisée.
          </p>
        ) : null}

        {messages.map((message) => {
          const mine = Number(message.author?.id) === Number(currentUser?.id);
          const role = roleLabel(message.author?.role);

          return (
            <article
              key={message.id}
              className={`hive-message-shell ${mine ? "mine" : "other"}`}
            >
              <span className="hive-message-avatar">
                {authorInitial(message.author)}
              </span>

              <div className="hive-context-message">
                <header>
                  <div>
                    <b>{message.author?.name || role}</b>
                    <span>{role}</span>
                  </div>
                  <time>{formatDate(message.created_at, false)}</time>
                </header>

                {message.body ? (
                  <p className="hive-message-body">{message.body}</p>
                ) : null}

                {(message.contexts || []).length ? (
                  <div className="hive-message-attachments">
                    {(message.contexts || []).map((context, index) => (
                      <ContextCard
                        key={`${message.id}-${index}`}
                        context={normalizeContext(context)}
                        onOpen={openContext}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}

        <span ref={endRef} />
      </div>

      <form
        className={`hive-context-composer ${dragActive ? "is-dragging" : ""}`}
        onSubmit={send}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setDragActive(false);
          }
        }}
        onDrop={handleDrop}
      >
        <div className="hive-context-dropzone">
          <div className="hive-context-dropzone-head">
            <small>
              {dragActive ? "DÉPOSEZ L'ÉLÉMENT ICI" : "CONTEXTE DU MESSAGE"}
            </small>
            <span>{pendingContexts.length}/4</span>
          </div>

          {pendingContexts.length ? (
            <div className="hive-context-pending-list">
              {pendingContexts.map((context) => (
                <ContextCard
                  key={contextKey(context)}
                  context={context}
                  onRemove={removeContext}
                />
              ))}
            </div>
          ) : (
            <span className="hive-context-drop-placeholder">
              Glissez un signal de la ruche ou un événement de la timeline Playback.
            </span>
          )}
        </div>

        <textarea
          rows="4"
          maxLength={4000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Écrire un message concernant cette ruche…"
          aria-label="Message à envoyer"
        />

        <footer>
          <span>
            <b className="hive-chat-character-count">{draft.length}/4000</b>
            {pendingContexts.length
              ? `${pendingContexts.length} contexte(s) joint(s)`
              : "Le contexte est facultatif"}
          </span>

          <button
            type="submit"
            disabled={sending || (!draft.trim() && !pendingContexts.length)}
          >
            <Send size={14} />
            {sending ? "Envoi…" : "Envoyer"}
          </button>
        </footer>
      </form>

      {error ? (
        <p className="hive-context-error" role="alert">{error}</p>
      ) : null}
    </section>
  );
}
