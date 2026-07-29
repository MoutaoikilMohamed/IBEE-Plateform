import { useEffect, useRef, useState } from "react";
import { GripVertical, MessageSquareText, X } from "lucide-react";
import ContextConversation from "./ContextConversation";
import "./twinConversationDock.css";

export default function TwinConversationDock({ hiveName, conversations = [], onClose }) {
  const [width, setWidth] = useState(() => Number(localStorage.getItem("ibee.twin-conversation.width")) || 352);
  const [selectedReference, setSelectedReference] = useState(null);
  const dragStart = useRef(null);

  useEffect(() => {
    setSelectedReference((current) => conversations.some((item) => item.reference === current) ? current : conversations[0]?.reference || null);
  }, [conversations]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-conversation.width", String(width));
  }, [width]);

  useEffect(() => {
    const move = (event) => {
      if (!dragStart.current) return;
      setWidth(Math.max(300, Math.min(520, dragStart.current.width + event.clientX - dragStart.current.x)));
    };
    const up = () => { dragStart.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const selected = conversations.find((item) => item.reference === selectedReference);
  const totalMessages = conversations.reduce((total, item) => total + Number(item.message_count || 0), 0);

  return <aside className="twin-conversation-dock" style={{ "--twin-conversation-width": `${width}px` }} aria-label="Messages liés à la ruche">
    <button
      type="button"
      className="twin-conversation-resizer"
      aria-label="Redimensionner les messages"
      title="Glisser pour redimensionner"
      onPointerDown={(event) => {
        dragStart.current = { x: event.clientX, width };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
    ><GripVertical size={16} /></button>
    <header className="twin-conversation-dock-head">
      <span className="twin-conversation-dock-icon"><MessageSquareText size={17} /></span>
      <div><span className="section-kicker">MESSAGES DE LA RUCHE</span><b>{hiveName}</b><small>{totalMessages} message{totalMessages > 1 ? "s" : ""} dans {conversations.length} fil{conversations.length > 1 ? "s" : ""}</small></div>
      <button type="button" onClick={onClose} aria-label="Fermer les messages" title="Fermer"><X size={17} /></button>
    </header>
    {conversations.length ? <>
      <nav className="twin-conversation-list" aria-label="Conversations de la ruche">
        {conversations.map((item) => <button type="button" key={item.reference} className={item.reference === selectedReference ? "active" : ""} onClick={() => setSelectedReference(item.reference)}>
          <span><b>{item.incident_reference || item.reference}</b><small>{item.title}</small></span>
          <em>{item.message_count || 0}</em>
        </button>)}
      </nav>
      <div className="twin-conversation-thread"><ContextConversation reference={selected?.reference || selectedReference} /></div>
    </> : <div className="twin-conversation-empty"><MessageSquareText size={22} /><b>Aucun échange actif</b><p>Les messages apparaîtront ici lorsqu’une demande de vérification locale sera créée pour cette ruche.</p></div>}
  </aside>;
}
