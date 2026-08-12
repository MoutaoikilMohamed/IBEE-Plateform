import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck, GripVertical, History, MessageSquareMore, Send, Siren, X } from "lucide-react";
import {
  createAnomalyFromTwinSignal,
  createIncident,
  getSupervisorLocalVerifications,
  qualifyAnomaly,
} from "../../api/incidentCoordination";
import { getCoordinationConversations } from "../../api/coordinationCommunication";
import ContextConversation from "./ContextConversation";
import "./twinIncidentPanel.css";

const LABELS = {
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Couvercle",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Source de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
};

function normalizeError(error) {
  return error?.response?.data?.detail?.message
    || error?.response?.data?.detail
    || error?.message
    || "L'action n'a pas pu être enregistrée.";
}

export default function TwinIncidentPanel({ twin, signal, signals = [], onSelectSignal, annotationSlot, onOpenCoordination, onStartLocalVerification, onMessageSummaryChange }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("ibee.twin-coordination.collapsed") === "true");
  const [width, setWidth] = useState(() => Number(localStorage.getItem("ibee.twin-coordination.width")) || 380);
  const [tab, setTab] = useState("summary");
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [verifications, setVerifications] = useState([]);
  const [loadingVerifications, setLoadingVerifications] = useState(false);
  const [description, setDescription] = useState("");
  const [incidentTitle, setIncidentTitle] = useState("");
  const [incident, setIncident] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const dragStart = useRef(null);

  const label = LABELS[signal?.signal_type] || signal?.signal_type || "Signal opérationnel";
  const isNormal = signal?.acquisition_status === "OK" && signal?.local_severity === "NORMAL";
  const attentionSignals = signals.filter((item) => {
    const severity = String(item.local_severity || "").toUpperCase();
    return item.acquisition_status !== "OK" || ["WARNING", "DEGRADED", "CRITICAL"].includes(severity);
  });
  const latestEvent = (twin.events || []).find((item) => (item.reason_codes || []).length) || twin.events?.[0];
  const primarySignal = attentionSignals[0] || signal || signals[0];
  const primaryReason = latestEvent?.reason_codes?.[0] || primarySignal?.local_state || "Aucune anomalie projetée";

  useEffect(() => {
    if (!signal) return;
    setDescription(`Signal concerné : ${label}\nÉtat projeté : ${signal.current_state}\nAcquisition : ${signal.acquisition_status}\n\n`);
    setIncidentTitle(`Contrôle ${label.toLowerCase()} · ${twin.hive_name}`);
    setIncident(null);
    setComposerOpen(false);
    setError("");
  }, [signal?.signal_type, twin?.hive_id]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-coordination.collapsed", String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem("ibee.twin-coordination.width", String(width));
  }, [width]);

  useEffect(() => {
    let active = true;
    setLoadingConversations(true);
    getCoordinationConversations()
      .then((items) => {
        if (!active) return;
        const related = items.filter((item) => item.hive_id === twin.hive_id);
        setConversations(related);
        setSelectedConversation((current) => current || related[0]?.reference || null);
      })
      .catch(() => active && setConversations([]))
      .finally(() => active && setLoadingConversations(false));
    return () => { active = false; };
  }, [twin?.hive_id]);

  useEffect(() => {
    const messageCount = conversations.reduce((total, item) => total + Number(item.message_count || 0), 0);
    onMessageSummaryChange?.({
      conversations,
      messageCount,
    });
  }, [conversations, onMessageSummaryChange]);

  useEffect(() => {
    if (tab !== "verification") return;
    let active = true;
    setLoadingVerifications(true);
    getSupervisorLocalVerifications({ hive_id: twin.hive_id })
      .then((payload) => active && setVerifications(payload.items || []))
      .catch(() => active && setVerifications([]))
      .finally(() => active && setLoadingVerifications(false));
    return () => { active = false; };
  }, [tab, twin?.hive_id, incident?.reference]);

  useEffect(() => {
    const onMove = (event) => {
      if (!dragStart.current) return;
      event.preventDefault();
      const next = Math.max(300, Math.min(620, dragStart.current.width + dragStart.current.x - event.clientX));
      setWidth(next);
    };
    const onUp = () => {
      dragStart.current = null;
      document.body.classList.remove("fleet-panel-is-resizing");
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.body.classList.remove("fleet-panel-is-resizing");
    };
  }, []);

  const create = async () => {
    if (!signal || isNormal) return;
    setCreating(true);
    setError("");
    try {
      let anomaly = await createAnomalyFromTwinSignal(twin.hive_id, signal.signal_type);
      if (anomaly.status === "DETECTED") {
        anomaly = await qualifyAnomaly(anomaly.code, description.trim() || `Qualification du signal ${label}.`);
      }
      if (anomaly.incident_reference) {
        setIncident({ reference: anomaly.incident_reference, title: incidentTitle, anomaly_code: anomaly.code });
        return;
      }
      if (anomaly.status !== "QUALIFIED") {
        throw new Error("Cette anomalie ne peut pas devenir un incident dans son état actuel.");
      }
      const created = await createIncident(anomaly.code, {
        title: incidentTitle.trim(),
        priority: signal.local_severity === "CRITICAL" ? "CRITICAL" : "HIGH",
        instructions: description.trim() || null,
      });
      setIncident({ ...created, anomaly_code: anomaly.code });
    } catch (requestError) {
      setError(normalizeError(requestError));
    } finally {
      setCreating(false);
    }
  };

  const requestVerification = () => {
    if (!incident) return;
    onStartLocalVerification?.({
      incident,
      twin,
      signal,
      anomaly: { code: incident.anomaly_code },
      description,
      onCreated: (verification) => {
        setIncident((current) => current ? { ...current, verificationRequested: true } : current);
        setVerifications((current) => [verification, ...current.filter((item) => item.reference !== verification.reference)]);
        setTab("verification");
      },
    });
  };

  return <aside
    className={`twin-incident-panel ${collapsed ? "collapsed" : ""}`}
    style={{ "--twin-incident-width": `${width}px` }}
    aria-label="Coordination de l'incident"
  >
    {!collapsed && <button
      type="button"
      className="twin-incident-resizer"
      aria-label="Redimensionner le panneau"
      title="Glisser pour redimensionner"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragStart.current = { x: event.clientX, width };
        document.body.classList.add("fleet-panel-is-resizing");
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onDoubleClick={() => setWidth(380)}
    ><GripVertical size={16}/></button>}
    <button type="button" className="twin-incident-collapse" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Ouvrir la coordination" : "Réduire la coordination"} title={collapsed ? "Ouvrir la coordination" : "Réduire la coordination"}>
      {collapsed ? <ChevronLeft size={18}/> : <ChevronRight size={18}/>}
    </button>
    {collapsed ? <span className="twin-incident-rail"><Siren size={17}/><b>Coordination</b></span> : <div className="twin-incident-content">
      <header><span className="twin-incident-icon"><Siren size={18}/></span><div><span className="section-kicker">COORDINATION CONTEXTUELLE</span><h2>{twin.hive_name}</h2><p>{label} · état projeté fiable</p></div></header>
      <nav className="twin-incident-tabs" aria-label="Vues de coordination">
        <button type="button" className={tab === "summary" ? "active" : ""} onClick={() => setTab("summary")}><Siren size={14}/> Synthèse</button>
        <button type="button" className={tab === "justification" ? "active" : ""} onClick={() => setTab("justification")}><ClipboardCheck size={14}/> Justification</button>
        <button type="button" className={tab === "action" ? "active" : ""} onClick={() => setTab("action")}><MessageSquareMore size={14}/> Coordination</button>
        <button type="button" className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}><History size={14}/> Historique</button>
      </nav>

      {tab === "summary" && <section className="twin-evidence-summary">
        <div className="twin-evidence-state"><span>ÉTAT OPÉRATIONNEL</span><b className={String(twin.global_severity || "NORMAL").toLowerCase()}>{twin.global_severity || "NORMAL"}</b><small>État calculé à partir des observations retenues</small></div>
        <div className="twin-evidence-cause"><span>CAUSE PRINCIPALE</span><b>{primaryReason.replaceAll("_", " ")}</b><p>{LABELS[primarySignal?.signal_type] || primarySignal?.signal_type || "Aucun signal contributif"}</p></div>
        <div className="twin-evidence-contributors"><span>SIGNAUX CONTRIBUTIFS</span>{signals.map((item) => <button type="button" key={item.signal_type} onClick={() => onSelectSignal?.(item.signal_type)}><i className={String(item.local_severity || "NORMAL").toLowerCase()}/><b>{LABELS[item.signal_type] || item.signal_type}</b><em>{item.local_severity || "NORMAL"}</em></button>)}</div>
      </section>}

      {tab === "justification" && <section className="twin-evidence-justification">
        <span className="section-kicker">PREUVES DE DÉCISION</span>
        <div className="twin-evidence-facts"><span><small>Politique</small><b>{twin.policy_version || "—"}</b></span><span><small>Événement source</small><b>{latestEvent?.source_event_id || twin.last_source_event_id || "—"}</b></span><span><small>Observé à</small><b>{latestEvent?.observed_at ? new Date(latestEvent.observed_at).toLocaleString("fr-FR") : "—"}</b></span><span><small>Projeté à</small><b>{twin.last_projected_at ? new Date(twin.last_projected_at).toLocaleString("fr-FR") : "—"}</b></span></div>
        <div className="twin-evidence-rule"><b>{primaryReason.replaceAll("_", " ")}</b><p>Cette justification provient de l'événement retenu et de la politique opérationnelle active.</p></div>
      </section>}

      {tab === "action" && <>
        <div className="twin-incident-signal"><span>Signal sélectionné</span><b>{label}</b><small>{String(signal?.current_state ?? "—")} · {signal?.acquisition_status || "—"}</small></div>
        <nav className="twin-incident-signals" aria-label="Signaux opérationnels">{signals.map((item) => <button type="button" key={item.signal_type} className={item.signal_type === signal?.signal_type ? "active" : ""} onClick={() => onSelectSignal?.(item.signal_type)}><span>{LABELS[item.signal_type] || item.signal_type}</span><em className={String(item.local_severity || "NORMAL").toLowerCase()}>{item.local_severity || "NORMAL"}</em></button>)}</nav>
        {isNormal ? <div className="twin-incident-normal"><b>Aucun incident à ouvrir</b><p>Le signal sélectionné est conforme. Le Twin n’ouvre un dossier que pour une anomalie projetée ou un défaut d’acquisition.</p></div> : <>
          {!incident && !composerOpen && <section className="twin-incident-action-card"><span className="section-kicker">ACTION RECOMMANDÉE</span><b>Ouvrir un dossier de suivi</b><p>La ruche conserve son état projeté. Le dossier reliera le signal, l’incident, les échanges et la vérification locale éventuelle.</p><button type="button" className="twin-incident-primary" onClick={() => setComposerOpen(true)}><Siren size={16}/> Préparer l’incident</button></section>}
          {!incident && composerOpen && <section className="twin-incident-composer"><header><div><span className="section-kicker">PRÉPARER L’INCIDENT</span><b>{label}</b></div><button type="button" onClick={() => setComposerOpen(false)} aria-label="Fermer la préparation"><X size={15}/></button></header><label>Contexte et consignes<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Décrire le problème et les vérifications attendues…"/></label><label>Intitulé de l'incident<input value={incidentTitle} onChange={(event) => setIncidentTitle(event.target.value)} maxLength={180}/></label><button type="button" className="twin-incident-primary" disabled={creating || !incidentTitle.trim()} onClick={create}><Siren size={16}/>{creating ? "Création en cours…" : "Créer l'incident"}</button></section>}
          {incident && <section className="twin-incident-created"><b>Incident {incident.reference}</b><span>{incident.title || incidentTitle}</span>{incident.verificationRequested ? <em>Demande envoyée à l’apiculteur</em> : <button type="button" onClick={requestVerification}><Send size={15}/> Demander une vérification locale</button>}</section>}
        </>}
        {error && <div className="twin-incident-error"><X size={14}/>{error}</div>}
      </>}

      {tab === "verification" && <section className="twin-incident-verification">
        <span className="section-kicker">VÉRIFICATION LOCALE</span>
        {loadingVerifications ? <p>Chargement des vérifications…</p> : verifications.length ? <div className="verification-list">{verifications.map((item) => <article key={item.reference}><div><b>{item.reference}</b><span>{item.reason}</span></div><em className={item.status.toLowerCase()}>{item.status}</em><small>{item.declared_at ? `Déclarée le ${new Date(item.declared_at).toLocaleDateString("fr-FR")}` : item.due_at ? `Échéance ${new Date(item.due_at).toLocaleDateString("fr-FR")}` : "Sans échéance"}</small></article>)}</div> : null}
        {incident ? <><b>{incident.reference}</b><p>Le dossier est prêt. Ouvrez l’assistant pour choisir l’apiculteur, les éléments à contrôler et le message initial.</p><button type="button" className="twin-incident-primary" onClick={requestVerification}><Send size={16}/> Préparer la demande</button></> : !verifications.length && <><b>Incident requis</b><p>Qualifiez d’abord le signal dans l’onglet « À traiter ». Une demande est toujours rattachée à un incident et à une ruche.</p></>}
      </section>}

      {tab === "conversations" && <section className="twin-incident-conversations">
        <span className="section-kicker">ÉCHANGES CONTEXTUALISÉS</span>
        {loadingConversations ? <p>Chargement des conversations…</p> : conversations.length ? <><div className="conversation-picker">{conversations.map((item) => <button type="button" key={item.reference} className={selectedConversation === item.reference ? "active" : ""} onClick={() => setSelectedConversation(item.reference)}><b>{item.incident_reference || item.reference}</b><span>{item.title}</span><em>{item.message_count || 0}</em></button>)}</div><ContextConversation reference={selectedConversation} compact/></> : <div className="twin-incident-normal"><b>Aucune conversation ouverte</b><p>La conversation est créée automatiquement avec la demande de vérification locale.</p></div>}
      </section>}

      {tab === "history" && <section className="twin-incident-history"><span className="section-kicker">OBSERVATIONS PROJETÉES</span>{(twin.events || []).length ? <ol>{twin.events.slice(0, 8).map((event) => <li key={event.id || `${event.event_type}-${event.observed_at}`}><b>{event.event_type || "Transition"}</b><span>{event.previous_value ?? "—"} → {event.new_value ?? "—"}</span><time>{event.observed_at ? new Date(event.observed_at).toLocaleString("fr-FR") : "—"}</time></li>)}</ol> : <p>Les transitions fiables de cette ruche apparaîtront ici après projection.</p>}</section>}

      {tab !== "conversations" && annotationSlot}
      <footer className="twin-incident-history-entry">
        <button type="button" onClick={onOpenCoordination}>
          <span className="twin-history-entry-icon"><History size={18}/></span>
          <span className="twin-history-entry-copy">
            <small>TRAÇABILITÉ OPÉRATIONNELLE</small>
            <b>Historique des incidents</b>
            <em>Consulter les dossiers, échanges et résolutions</em>
          </span>
          <span className="twin-history-entry-count">Ouvrir</span>
          <ChevronRight size={18}/>
        </button>
      </footer>
    </div>}
  </aside>;
}
