import { useEffect, useRef, useState } from "react";
import { ImagePlus, MessageSquareText, Send } from "lucide-react";
import { getCoordinationConversation, getCoordinationConversationWsUrl, sendCoordinationMessage } from "../../api/coordinationCommunication";
import "./contextConversation.css";

const errorText = (error) => error?.response?.data?.detail || "La conversation est momentanément indisponible.";

export default function ContextConversation({ reference, compact = false }) {
  const [conversation, setConversation] = useState(null);
  const [body, setBody] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  useEffect(() => {
    let active = true;
    if (!reference) { setConversation(null); return undefined; }
    getCoordinationConversation(reference).then((payload) => { if (active) setConversation(payload); }).catch((requestError) => active && setError(errorText(requestError)));
    const socket = new WebSocket(getCoordinationConversationWsUrl(reference));
    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type !== "coordination_message") return;
      setConversation((current) => current ? { ...current, messages: current.messages.some((message) => message.id === payload.message.id) ? current.messages : [...current.messages, payload.message] } : current);
    };
    return () => { active = false; socket.close(); };
  }, [reference]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [conversation?.messages?.length]);
  const send = async (event) => {
    event.preventDefault();
    if (!body.trim() || !reference) return;
    setSending(true); setError("");
    try {
      const message = await sendCoordinationMessage(reference, { body: body.trim(), attachment_type: attachmentUrl.trim() ? "image" : null, attachment_url: attachmentUrl.trim() || null, client_message_id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}` });
      setConversation((current) => current ? { ...current, messages: current.messages.some((item) => item.id === message.id) ? current.messages : [...current.messages, message] } : current);
      setBody(""); setAttachmentUrl("");
    } catch (requestError) { setError(errorText(requestError)); }
    finally { setSending(false); }
  };
  if (!reference) return <div className="context-conversation empty"><MessageSquareText size={20}/><p>Ouvrez une demande de vérification pour démarrer une conversation contextualisée.</p></div>;
  if (!conversation) return <div className="context-conversation loading">Chargement de la conversation…</div>;
  return <section className={`context-conversation ${compact ? "compact" : ""}`}><header><div><span className="section-kicker">CONVERSATION CONTEXTUALISÉE</span><b>{conversation.hive_name}</b><small>{conversation.incident_reference || conversation.title}</small></div></header><div className="context-message-list">{conversation.messages.map((message) => <article key={message.id} className={message.kind === "SYSTEM" ? "system" : "user"}><div><b>{message.kind === "SYSTEM" ? "I-BEE" : message.sender?.name || "Utilisateur I-BEE"}</b><time>{new Date(message.created_at).toLocaleString("fr-FR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" })}</time></div><p>{message.body}</p>{message.attachment_url && <a href={message.attachment_url} target="_blank" rel="noreferrer">Ouvrir la pièce jointe</a>}</article>)}<span ref={endRef}/></div><form onSubmit={send}><textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Écrire un message lié à cette vérification…"/><div><label className="attachment"><ImagePlus size={15}/><input value={attachmentUrl} onChange={(event) => setAttachmentUrl(event.target.value)} placeholder="URL d'une photo (facultatif)"/></label><button type="submit" disabled={sending || !body.trim()}><Send size={15}/>{sending ? "Envoi…" : "Envoyer"}</button></div></form>{error && <p className="conversation-error" role="alert">{typeof error === "string" ? error : "Une erreur est survenue."}</p>}</section>;
}
