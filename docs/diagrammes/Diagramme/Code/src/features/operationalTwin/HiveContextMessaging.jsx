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


function formatDate(value) {
  if (!value) return "Instant non disponible";

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "Instant non disponible";
  }

  return new Intl.DateTimeFormat(
    "fr-FR",
    {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }
  ).format(parsed);
}


function roleLabel(role) {
  const normalized = String(
    role || ""
  ).toLowerCase();

  if (normalized === "supervisor") {
    return "Superviseur";
  }

  if (normalized === "user") {
    return "Apiculteur";
  }

  if (normalized === "admin") {
    return "Administration";
  }

  if (normalized === "superuser") {
    return "Supervision";
  }

  return "Utilisateur I-BEE";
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
    type: String(
      context?.type || ""
    ).toUpperCase(),

    label: String(
      context?.label || "Contexte I-BEE"
    ),

    state: context?.state
      ? String(context.state)
      : null,

    captured_at:
      context?.captured_at || null,

    payload:
      context?.payload &&
      typeof context.payload === "object"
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
  const isPlayback =
    context.type === "PLAYBACK_STATE";

  const details = isPlayback
    ? (
        context.payload?.detail ||
        context.payload?.title ||
        "Instant historique partagé"
      )
    : (
        context.payload?.value ||
        context.payload?.severity ||
        context.state ||
        "Signal partagé"
      );


  const startDrag = (event) => {
    if (!source) return;

    event.dataTransfer.effectAllowed =
      "copy";

    event.dataTransfer.setData(
      DND_TYPE,
      JSON.stringify(context)
    );

    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify(context)
    );
  };


  return (
    <article
      className={
        `hive-context-card ${
          source ? "is-source" : ""
        }`
      }
      draggable={source}
      onDragStart={startDrag}
    >
      <span className="hive-context-card-icon">
        {isPlayback
          ? <History size={15} />
          : <Sparkles size={15} />
        }
      </span>

      <div className="hive-context-card-copy">
        <small>
          {isPlayback
            ? "INSTANT PLAYBACK"
            : "SIGNAL SÉLECTIONNÉ"
          }
        </small>

        <b>{context.label}</b>

        <span>{details}</span>

        <time>
          {formatDate(
            context.captured_at
          )}
        </time>
      </div>

      <div className="hive-context-card-actions">

        {source && (
          <button
            type="button"
            onClick={() =>
              onAdd?.(context)
            }
            title="Ajouter à l'échange"
          >
            <Plus size={14} />
          </button>
        )}

        {!source && onOpen && (
          <button
            type="button"
            onClick={() =>
              onOpen(context)
            }
          >
            {isPlayback
              ? "Voir le Playback"
              : "Voir le signal"
            }
          </button>
        )}

        {!source && onRemove && (
          <button
            type="button"
            className="remove"
            onClick={() =>
              onRemove(context)
            }
            title="Retirer"
          >
            <X size={13} />
          </button>
        )}

      </div>
    </article>
  );
}


export default function HiveContextMessaging({
  twin,
  selectedSignal,
  signalCapturedAt,
  replayFrame,
  replayOpen,
  onOpenSignal,
  onOpenPlayback,
  onBack,
}) {

  const currentUser =
    useAuthStore(
      (state) => state.user
    );

  const [messages, setMessages] =
    useState([]);

  const [draft, setDraft] =
    useState("");

  const [
    pendingContexts,
    setPendingContexts,
  ] = useState([]);

  const [loading, setLoading] =
    useState(true);

  const [sending, setSending] =
    useState(false);

  const [error, setError] =
    useState("");

  const [
    dragActive,
    setDragActive,
  ] = useState(false);

  const endRef = useRef(null);


  /* ===============================
     CONTEXTE DU SIGNAL SÉLECTIONNÉ
     =============================== */

  const signalContext =
    useMemo(() => {

      if (!selectedSignal) {
        return null;
      }

      return normalizeContext({
        type: "SIGNAL",

        label:
          selectedSignal.label ||
          selectedSignal.signal_type ||
          "Signal",

        state:
          selectedSignal.local_severity ||
          null,

        captured_at:
          signalCapturedAt ||
          new Date().toISOString(),

        payload: {
          signal_type:
            selectedSignal.signal_type,

          value:
            selectedSignal.renderedValue ??
            selectedSignal.current_state ??
            "Indisponible",

          severity:
            selectedSignal.local_severity ||
            null,
        },
      });

    }, [
      selectedSignal,
      signalCapturedAt,
    ]);


  /* ===============================
     CONTEXTE DU PLAYBACK
     =============================== */

  const playbackContext =
    useMemo(() => {

      if (
        !replayOpen ||
        !replayFrame
      ) {
        return null;
      }

      return normalizeContext({
        type: "PLAYBACK_STATE",

        label:
          replayFrame.title ||
          "Instant Playback",

        state:
          replayFrame.severity ||
          null,

        captured_at:
          replayFrame.timestamp ||
          null,

        payload: {
          frame_id:
            replayFrame.id,

          title:
            replayFrame.title,

          detail:
            replayFrame.detail,
        },
      });

    }, [
      replayFrame,
      replayOpen,
    ]);


  /* ===============================
     CHARGEMENT MESSAGES
     =============================== */

  const loadMessages =
    useCallback(
      async ({
        silent = false,
      } = {}) => {

        if (!twin?.hive_id) {
          return;
        }

        if (!silent) {
          setLoading(true);
        }

        try {

          const payload =
            await getHiveContextMessages(
              twin.hive_id
            );

          setMessages(
            payload.items || []
          );

          setError("");

        } catch (requestError) {

          setError(
            requestError
              ?.response
              ?.data
              ?.detail ||
            "Les échanges sont momentanément indisponibles."
          );

        } finally {

          if (!silent) {
            setLoading(false);
          }

        }
      },
      [twin?.hive_id]
    );


  useEffect(() => {

    setMessages([]);
    setDraft("");
    setPendingContexts([]);

    void loadMessages();

  }, [loadMessages]);


  /*
   * Rafraîchissement léger.
   * Ce n'est PAS présenté comme
   * une messagerie temps réel.
   */
  useEffect(() => {

    const timer =
      window.setInterval(
        () =>
          void loadMessages({
            silent: true,
          }),
        5000,
      );

    return () =>
      window.clearInterval(timer);

  }, [loadMessages]);


  useEffect(() => {

    endRef.current?.scrollIntoView({
      block: "end",
      behavior: "smooth",
    });

  }, [messages.length]);


  /* ===============================
     AJOUT CONTEXTE
     =============================== */

  const addContext =
    (rawContext) => {

      const context =
        normalizeContext(
          rawContext
        );

      setPendingContexts(
        (current) => {

          const key =
            contextKey(context);

          if (
            current.some(
              (item) =>
                contextKey(item) === key
            )
          ) {
            return current;
          }

          return [
            ...current,
            context,
          ].slice(-4);
        }
      );
    };


  const removeContext =
    (context) => {

      const key =
        contextKey(context);

      setPendingContexts(
        (current) =>
          current.filter(
            (item) =>
              contextKey(item) !== key
          )
      );
    };


  /* ===============================
     DRAG & DROP
     =============================== */

  const handleDrop =
    (event) => {

      event.preventDefault();

      setDragActive(false);

      const raw =
        event.dataTransfer.getData(
          DND_TYPE
        ) ||
        event.dataTransfer.getData(
          "text/plain"
        );

      if (!raw) return;

      try {

        addContext(
          JSON.parse(raw)
        );

      } catch {

        setError(
          "Le contexte glissé n'est pas exploitable."
        );

      }
    };


  /* ===============================
     ENVOI
     =============================== */

  const send =
    async (event) => {

      event.preventDefault();

      if (
        (
          !draft.trim() &&
          !pendingContexts.length
        ) ||
        sending
      ) {
        return;
      }

      setSending(true);

      try {

        const message =
          await sendHiveContextMessage(
            twin.hive_id,
            {
              body:
                draft.trim(),

              contexts:
                pendingContexts,
            }
          );

        setMessages(
          (current) =>
            current.some(
              (item) =>
                item.id === message.id
            )
              ? current
              : [
                  ...current,
                  message,
                ]
        );

        setDraft("");
        setPendingContexts([]);
        setError("");

      } catch (requestError) {

        setError(
          requestError
            ?.response
            ?.data
            ?.detail ||
          "Le message n'a pas pu être envoyé."
        );

      } finally {

        setSending(false);

      }
    };


  /* ===============================
     RETOUR VERS CONTEXTE
     =============================== */

  const openContext =
    (context) => {

      if (
        context.type === "SIGNAL"
      ) {

        onOpenSignal?.(
          context
            .payload
            ?.signal_type
        );

        return;
      }

      if (
        context.type ===
        "PLAYBACK_STATE"
      ) {

        onOpenPlayback?.(
          context.captured_at,
          context
            .payload
            ?.frame_id
        );

      }
    };


  return (
    <section
      className="hive-context-messaging"
      aria-label={
        `Échanges contextualisés de ${twin.hive_name}`
      }
    >

      <header className="hive-chat-header">

  <button
    type="button"
    className="hive-chat-back"
    onClick={onBack}
    aria-label="Retour aux outils"
    title="Retour aux outils"
  >
    <ArrowLeft size={16} />
  </button>


  <div className="hive-chat-heading">

    <span className="section-kicker">
      ESPACE CONTEXTUALISÉ
    </span>

    <h3>
      Échanges · {twin.hive_name}
    </h3>

    <div className="hive-chat-participants">

      <span className="participant-avatar supervisor">
        S
      </span>

      <span>Superviseur</span>

      <i />

      <span className="participant-avatar beekeeper">
        A
      </span>

      <span>Apiculteur</span>

    </div>

  </div>


  <button
    type="button"
    className="hive-chat-refresh"
    onClick={() =>
      void loadMessages()
    }
    title="Actualiser"
    aria-label="Actualiser les échanges"
  >
    <RefreshCw size={15} />
  </button>

</header>


      {/* ÉLÉMENTS DRAGGABLES */}

     <div className="hive-context-sources">

  <div className="hive-context-source-title">
    <small>
      CONTEXTE DISPONIBLE
    </small>

    <span>
      Glisser ou ajouter
    </span>
  </div>

  {signalContext && (
    <ContextCard
      context={signalContext}
      source
      onAdd={addContext}
    />
  )}

  {playbackContext && (
    <ContextCard
      context={playbackContext}
      source
      onAdd={addContext}
    />
  )}

</div>


      {/* HISTORIQUE */}

      <div className="hive-context-thread">

        {loading && (
          <p className="hive-context-empty">
            Chargement des échanges…
          </p>
        )}

        {!loading &&
          !messages.length && (
          <p className="hive-context-empty">
            Aucun échange pour cette ruche.
            Sélectionnez un signal puis
            glissez sa carte dans la zone
            de message.
          </p>
        )}


        {messages.map(
          (message) => {

            const mine =
              Number(
                message.author?.id
              ) ===
              Number(
                currentUser?.id
              );

            return (
              <article
                key={message.id}
                className={
                  `hive-context-message ${
                    mine ? "mine" : ""
                  }`
                }
              >

                <header>

                  <b>
                    {
                      message
                        .author
                        ?.name ||
                      roleLabel(
                        message
                          .author
                          ?.role
                      )
                    }
                  </b>

                  <span>
                    {roleLabel(
                      message
                        .author
                        ?.role
                    )}
                  </span>

                  <time>
                    {formatDate(
                      message
                        .created_at
                    )}
                  </time>

                </header>


                {(message.contexts || [])
                  .map(
                    (
                      context,
                      index
                    ) => (

                      <ContextCard
                        key={
                          `${message.id}-${index}`
                        }
                        context={
                          normalizeContext(
                            context
                          )
                        }
                        onOpen={
                          openContext
                        }
                      />

                    )
                  )
                }


                {message.body && (
                  <p>
                    {message.body}
                  </p>
                )}

              </article>
            );
          }
        )}

        <span ref={endRef} />

      </div>


      {/* COMPOSER */}

      <form
        className={
          `hive-context-composer ${
            dragActive
              ? "is-dragging"
              : ""
          }`
        }

        onSubmit={send}

        onDragEnter={
          (event) => {
            event.preventDefault();
            setDragActive(true);
          }
        }

        onDragOver={
          (event) => {
            event.preventDefault();

            event.dataTransfer
              .dropEffect = "copy";
          }
        }

        onDragLeave={
          (event) => {

            if (
              !event.currentTarget
                .contains(
                  event.relatedTarget
                )
            ) {
              setDragActive(false);
            }
          }
        }

        onDrop={handleDrop}
      >

        <div className="hive-context-dropzone">

          <small>
            {dragActive
              ? "DÉPOSEZ L'ÉLÉMENT ICI"
              : "CONTEXTE DU MESSAGE"
            }
          </small>


          {pendingContexts.length
            ? pendingContexts.map(
                (context) => (

                  <ContextCard
                    key={
                      contextKey(
                        context
                      )
                    }
                    context={context}
                    onRemove={
                      removeContext
                    }
                  />

                )
              )

            : (
              <span>
                Glissez un signal
                ou l'instant courant
                du Playback.
              </span>
            )
          }

        </div>


        <textarea
          rows="3"
          value={draft}
          onChange={
            (event) =>
              setDraft(
                event.target.value
              )
          }
          placeholder="Écrire un message concernant cette ruche…"
        />


        <footer>

          <span>
            {pendingContexts.length
              ? `${pendingContexts.length} élément(s) joint(s)`
              : "Contexte facultatif"
            }
          </span>

          <button
            type="submit"
            disabled={
              sending ||
              (
                !draft.trim() &&
                !pendingContexts.length
              )
            }
          >

            <Send size={14} />

            {sending
              ? "Envoi…"
              : "Envoyer"
            }

          </button>

        </footer>

      </form>


      {error && (
        <p
          className="hive-context-error"
          role="alert"
        >
          {error}
        </p>
      )}

    </section>
  );
}
