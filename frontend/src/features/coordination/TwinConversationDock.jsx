import { useEffect, useMemo, useRef, useState } from "react";
import {
  GripVertical,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Minus,
  Move,
  RotateCcw,
  X,
} from "lucide-react";
import ContextConversation from "./ContextConversation";
import "./twinConversationDock.css";

const DEFAULT_GEOMETRY = {
  x: 18,
  y: 18,
  width: 430,
  height: 640,
};

const MIN_WIDTH = 340;
const MIN_HEIGHT = 390;
const EDGE_MARGIN = 10;

function numberFromStorage(key, fallback) {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) ? value : fallback;
}

function initialGeometry() {
  return {
    x: numberFromStorage("ibee.twin-conversation.x", DEFAULT_GEOMETRY.x),
    y: numberFromStorage("ibee.twin-conversation.y", DEFAULT_GEOMETRY.y),
    width: numberFromStorage("ibee.twin-conversation.width", DEFAULT_GEOMETRY.width),
    height: numberFromStorage("ibee.twin-conversation.height", DEFAULT_GEOMETRY.height),
  };
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

export default function TwinConversationDock({ hiveName, conversations = [], onClose }) {
  const [geometry, setGeometry] = useState(initialGeometry);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("ibee.twin-conversation.collapsed") === "true",
  );
  const [maximized, setMaximized] = useState(false);
  const [selectedReference, setSelectedReference] = useState(null);
  const dockRef = useRef(null);
  const interactionRef = useRef(null);

  const selected = useMemo(
    () => conversations.find((item) => item.reference === selectedReference),
    [conversations, selectedReference],
  );

  const totalMessages = useMemo(
    () => conversations.reduce((total, item) => total + Number(item.message_count || 0), 0),
    [conversations],
  );

  useEffect(() => {
    setSelectedReference((current) => (
      conversations.some((item) => item.reference === current)
        ? current
        : conversations[0]?.reference || null
    ));
  }, [conversations]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-conversation.x", String(Math.round(geometry.x)));
    localStorage.setItem("ibee.twin-conversation.y", String(Math.round(geometry.y)));
    localStorage.setItem("ibee.twin-conversation.width", String(Math.round(geometry.width)));
    localStorage.setItem("ibee.twin-conversation.height", String(Math.round(geometry.height)));
  }, [geometry]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-conversation.collapsed", String(collapsed));
  }, [collapsed]);

  const constrainGeometry = (candidate) => {
    const parent = dockRef.current?.offsetParent;
    const availableWidth = parent?.clientWidth || window.innerWidth;
    const availableHeight = parent?.clientHeight || window.innerHeight;
    const maximumWidth = Math.max(MIN_WIDTH, availableWidth - EDGE_MARGIN * 2);
    const maximumHeight = Math.max(MIN_HEIGHT, availableHeight - EDGE_MARGIN * 2);
    const width = clamp(candidate.width, MIN_WIDTH, maximumWidth);
    const height = clamp(candidate.height, MIN_HEIGHT, maximumHeight);

    return {
      width,
      height,
      x: clamp(candidate.x, EDGE_MARGIN, Math.max(EDGE_MARGIN, availableWidth - width - EDGE_MARGIN)),
      y: clamp(candidate.y, EDGE_MARGIN, Math.max(EDGE_MARGIN, availableHeight - height - EDGE_MARGIN)),
    };
  };

  useEffect(() => {
    const keepInsideParent = () => {
      if (!maximized) {
        setGeometry((current) => constrainGeometry(current));
      }
    };

    keepInsideParent();
    window.addEventListener("resize", keepInsideParent);
    return () => window.removeEventListener("resize", keepInsideParent);
  }, [maximized]);

  useEffect(() => {
    const handleMove = (event) => {
      const interaction = interactionRef.current;
      if (!interaction) return;

      const deltaX = event.clientX - interaction.pointerX;
      const deltaY = event.clientY - interaction.pointerY;
      const base = interaction.geometry;
      let candidate = base;

      if (interaction.mode === "move") {
        candidate = { ...base, x: base.x + deltaX, y: base.y + deltaY };
      } else if (interaction.mode === "resize-east") {
        candidate = { ...base, width: base.width + deltaX };
      } else if (interaction.mode === "resize-south") {
        candidate = { ...base, height: base.height + deltaY };
      } else if (interaction.mode === "resize-corner") {
        candidate = {
          ...base,
          width: base.width + deltaX,
          height: base.height + deltaY,
        };
      }

      setGeometry(constrainGeometry(candidate));
    };

    const stopInteraction = () => {
      interactionRef.current = null;
      document.body.classList.remove("twin-conversation-is-moving");
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", stopInteraction);
    window.addEventListener("pointercancel", stopInteraction);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", stopInteraction);
      window.removeEventListener("pointercancel", stopInteraction);
      document.body.classList.remove("twin-conversation-is-moving");
    };
  }, []);

  const startInteraction = (mode, event) => {
    if (event.button !== 0 || maximized) return;
    event.preventDefault();
    event.stopPropagation();

    interactionRef.current = {
      mode,
      pointerX: event.clientX,
      pointerY: event.clientY,
      geometry: { ...geometry },
    };

    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.classList.add("twin-conversation-is-moving");
  };

  const resetGeometry = () => {
    setMaximized(false);
    setGeometry(constrainGeometry(DEFAULT_GEOMETRY));
  };

  const style = {
    "--twin-conversation-x": `${geometry.x}px`,
    "--twin-conversation-y": `${geometry.y}px`,
    "--twin-conversation-width": `${geometry.width}px`,
    "--twin-conversation-height": `${geometry.height}px`,
  };

  if (collapsed) {
    return (
      <aside
        ref={dockRef}
        className="twin-conversation-mini"
        style={style}
        aria-label="Messagerie réduite de la ruche"
      >
        <button
          type="button"
          className="twin-conversation-mini-drag"
          aria-label="Déplacer la messagerie réduite"
          title="Glisser pour déplacer"
          onPointerDown={(event) => startInteraction("move", event)}
        >
          <Move size={15} />
        </button>
        <span className="twin-conversation-mini-icon">
          <MessageSquareText size={18} />
          {totalMessages > 0 && <i>{totalMessages > 99 ? "99+" : totalMessages}</i>}
        </span>
        <span className="twin-conversation-mini-copy">
          <b>{hiveName}</b>
          <small>{conversations.length ? `${totalMessages} message${totalMessages > 1 ? "s" : ""}` : "Aucun échange actif"}</small>
        </span>
        <button type="button" onClick={() => setCollapsed(false)} aria-label="Restaurer la messagerie" title="Restaurer">
          <Maximize2 size={16} />
        </button>
        <button type="button" onClick={onClose} aria-label="Fermer la messagerie" title="Fermer">
          <X size={16} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      ref={dockRef}
      className={`twin-conversation-dock ${maximized ? "is-maximized" : ""}`}
      style={style}
      aria-label="Messages liés à la ruche"
    >
      <button
        type="button"
        className="twin-conversation-resizer is-east"
        aria-label="Redimensionner la largeur de la messagerie"
        title="Glisser pour modifier la largeur"
        onPointerDown={(event) => startInteraction("resize-east", event)}
      />
      <button
        type="button"
        className="twin-conversation-resizer is-south"
        aria-label="Redimensionner la hauteur de la messagerie"
        title="Glisser pour modifier la hauteur"
        onPointerDown={(event) => startInteraction("resize-south", event)}
      />
      <button
        type="button"
        className="twin-conversation-resizer is-corner"
        aria-label="Redimensionner la messagerie"
        title="Glisser pour modifier la largeur et la hauteur"
        onPointerDown={(event) => startInteraction("resize-corner", event)}
      >
        <GripVertical size={15} />
      </button>

      <header
        className="twin-conversation-dock-head"
        onPointerDown={(event) => {
          if (event.target.closest("button")) return;
          startInteraction("move", event);
        }}
      >
        <span className="twin-conversation-drag-indicator" aria-hidden="true">
          <Move size={15} />
        </span>
        <span className="twin-conversation-dock-icon">
          <MessageSquareText size={19} />
        </span>
        <div>
          <span className="section-kicker">MESSAGES DE LA RUCHE</span>
          <b>{hiveName}</b>
          <small>
            <i className={conversations.length ? "is-live" : ""} />
            {conversations.length
              ? `${totalMessages} message${totalMessages > 1 ? "s" : ""} · ${conversations.length} fil${conversations.length > 1 ? "s" : ""}`
              : "En attente d’une conversation contextualisée"}
          </small>
        </div>
        <nav className="twin-conversation-window-actions" aria-label="Actions de la fenêtre de messagerie">
          <button type="button" onClick={resetGeometry} aria-label="Réinitialiser la position" title="Réinitialiser la position et la taille">
            <RotateCcw size={15} />
          </button>
          <button type="button" onClick={() => setMaximized((current) => !current)} aria-label={maximized ? "Restaurer la fenêtre" : "Agrandir la fenêtre"} title={maximized ? "Restaurer" : "Agrandir"}>
            {maximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" onClick={() => setCollapsed(true)} aria-label="Réduire la messagerie" title="Réduire">
            <Minus size={17} />
          </button>
          <button type="button" className="close" onClick={onClose} aria-label="Fermer les messages" title="Fermer">
            <X size={17} />
          </button>
        </nav>
      </header>

      {conversations.length ? (
        <>
          <nav className="twin-conversation-list" aria-label="Conversations de la ruche">
            {conversations.map((item) => (
              <button
                type="button"
                key={item.reference}
                className={item.reference === selectedReference ? "active" : ""}
                onClick={() => setSelectedReference(item.reference)}
              >
                <span className="conversation-list-status" aria-hidden="true" />
                <span>
                  <b>{item.incident_reference || item.reference}</b>
                  <small>{item.title}</small>
                </span>
                <em>{item.message_count || 0}</em>
              </button>
            ))}
          </nav>
          <div className="twin-conversation-thread">
            <ContextConversation reference={selected?.reference || selectedReference} />
          </div>
        </>
      ) : (
        <div className="twin-conversation-empty">
          <div className="twin-conversation-empty-visual" aria-hidden="true">
            <span><MessageSquareText size={29} /></span>
            <i />
            <i />
          </div>
          <span className="section-kicker">ESPACE COLLABORATIF</span>
          <b>Aucun échange actif</b>
          <p>
            Une conversation sécurisée apparaîtra automatiquement lorsqu’une demande de vérification locale sera créée pour cette ruche.
          </p>
          <div className="twin-conversation-empty-steps">
            <span><i>1</i> Incident qualifié</span>
            <span><i>2</i> Vérification demandée</span>
            <span><i>3</i> Échange contextualisé</span>
          </div>
          <small>Déplacez cette fenêtre par son en-tête, puis redimensionnez-la depuis ses bordures.</small>
        </div>
      )}

      <footer className="twin-conversation-dock-footer">
        <span><Move size={13} /> Glisser l’en-tête</span>
        <span><GripVertical size={13} /> Redimensionner</span>
        <span className={conversations.length ? "online" : "idle"}>{conversations.length ? "Canal actif" : "Canal en veille"}</span>
      </footer>
    </aside>
  );
}
