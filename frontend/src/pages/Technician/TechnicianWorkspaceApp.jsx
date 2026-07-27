import { createElement, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuthStore from "../../store/useAuthStore";
import ProfilePage from "../Settings/ProfilePage";
import SupportModal from "../Auth/components/SupportModal";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CirclePause,
  ClipboardCheck,
  Clock3,
  FileText,
  Headphones,
  Inbox,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  Play,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";

const STORAGE_KEY = "ibee.technician.workspace.v2";

const INITIAL_REQUESTS = [
  {
    id: "INT-2026-041",
    hive: "Ruche-4A12",
    apiary: "Rucher Al Amal, Agadir",
    priority: "CRITICAL",
    title: "Alimentation principale absente",
    summary: "Le basculement vers la source de secours est actif.",
    incident: "POWER_MAIN_ABSENT",
    requestedAt: "2026-07-27T09:12:00Z",
    dueAt: "2026-07-27T13:00:00Z",
    signals: [
      ["Alimentation principale", "ABSENTE", "bad"],
      ["Source de secours", "DISPONIBLE", "ok"],
      ["Couvercle", "FERME", "ok"],
      ["Zone autorisee", "DANS LA ZONE", "ok"],
    ],
    instruction: "Verifier le cable d'alimentation, le fusible de protection et le connecteur du boitier embarque.",
  },
  {
    id: "INT-2026-039",
    hive: "Ruche-3C08",
    apiary: "Rucher Tikiouine, Agadir",
    priority: "HIGH",
    title: "Couvercle ouvert hors inspection",
    summary: "Ouverture persistante detectee depuis 12 minutes.",
    incident: "LID_OPEN_PROLONGED",
    requestedAt: "2026-07-27T08:25:00Z",
    dueAt: "2026-07-27T12:00:00Z",
    signals: [
      ["Couvercle", "OUVERT", "warn"],
      ["Reference magnetique", "PRESENTE", "ok"],
      ["Alimentation principale", "PRESENTE", "ok"],
      ["Zone autorisee", "DANS LA ZONE", "ok"],
    ],
    instruction: "Verifier si une inspection etait planifiee, puis controler le contact du couvercle.",
  },
];

const STATUS_META = {
  ACCEPTED: ["Acceptee", "info"],
  IN_PROGRESS: ["En cours", "warn"],
  BLOCKED: ["Bloquee", "bad"],
  PENDING_VALIDATION: ["A valider", "purple"],
  COMPLETED: ["Terminee", "ok"],
};

const PRIORITY_META = {
  CRITICAL: ["Critique", "bad"],
  HIGH: ["Haute", "warn"],
  MEDIUM: ["Normale", "info"],
  LOW: ["Basse", "neutral"],
};

const formatDate = (value) => new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
}).format(new Date(value));

const now = () => new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit", minute: "2-digit",
}).format(new Date());

function initialWorkspace() {
  return { requests: INITIAL_REQUESTS, interventions: [], conversations: {} };
}

function loadWorkspace() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const parsed = stored ? JSON.parse(stored) : null;
    if (!parsed || !Array.isArray(parsed.requests) || !Array.isArray(parsed.interventions)) return initialWorkspace();
    return { ...initialWorkspace(), ...parsed };
  } catch {
    return initialWorkspace();
  }
}

function Badge({ value, type = "status" }) {
  const [label, tone] = (type === "priority" ? PRIORITY_META : STATUS_META)[value] ?? [value, "neutral"];
  return <span className={`tw-badge ${tone}`}>{label}</span>;
}

function EmptyState({ icon: Icon, title, children, action }) {
  return <section className="tw-empty-state"><span>{createElement(Icon, { size: 25 })}</span><h2>{title}</h2><p>{children}</p>{action}</section>;
}

function RequestCard({ request, onAccept, onDecline }) {
  return <article className="tw-request-card">
    <header><div><Badge value={request.priority} type="priority" /><span>{request.id}</span></div><time><Clock3 size={13} /> Echeance {formatDate(request.dueAt)}</time></header>
    <h3>{request.title}</h3><p>{request.summary}</p>
    <dl><div><dt>Ruche</dt><dd>{request.hive}</dd></div><div><dt>Site</dt><dd>{request.apiary}</dd></div><div><dt>Incident</dt><dd>{request.incident}</dd></div></dl>
    <footer><button type="button" className="secondary" onClick={() => onDecline(request)}><XCircle size={15} /> Refuser</button><button type="button" className="primary" onClick={() => onAccept(request)}><CheckCircle2 size={15} /> Accepter</button></footer>
  </article>;
}

function InterventionList({ items, selectedId, onSelect, query, onQuery }) {
  const visible = items.filter((item) => `${item.id} ${item.hive} ${item.title} ${item.apiary}`.toLowerCase().includes(query.toLowerCase()));
  if (!items.length) return <EmptyState icon={ClipboardCheck} title="Aucune intervention acceptée">Les demandes acceptées depuis votre boîte d’affectation apparaîtront ici.</EmptyState>;
  return <div className="tw-list-panel"><header><div><small>CENTRE D'INTERVENTIONS</small><h3>{visible.length} intervention(s)</h3></div></header><label className="tw-search"><Search size={15} /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Rechercher une ruche ou un incident" /></label><div className="tw-intervention-list">{visible.map((item) => <button type="button" key={item.id} onClick={() => onSelect(item.id)} className={`tw-intervention-row ${selectedId === item.id ? "selected" : ""}`}><span className={`tw-priority-bar ${PRIORITY_META[item.priority][1]}`} /><div><div className="tw-row-title"><strong>{item.hive}</strong><Badge value={item.status} /></div><span>{item.title}</span><small>{item.id} - {item.apiary}</small></div><div className="tw-row-meta"><Badge value={item.priority} type="priority" /><time>{formatDate(item.dueAt)}</time></div><ChevronRight size={17} /></button>)}</div></div>;
}

function InterventionDetail({ item, onOpenMessages, onOpenPanel }) {
  if (!item) return <EmptyState icon={ClipboardCheck} title="Sélectionnez une intervention">Le détail de la ruche, les signaux et les actions terrain seront affichés ici.</EmptyState>;
  const isStarted = ["IN_PROGRESS", "BLOCKED", "PENDING_VALIDATION", "COMPLETED"].includes(item.status);
  return <section className="tw-detail-panel tw-intervention-focus"><header className="tw-detail-header"><div><span>INTERVENTION {item.id}</span><h2>{item.title}</h2><p><MapPin size={14} /> {item.hive} - {item.apiary}</p></div><div><Badge value={item.priority} type="priority" /><Badge value={item.status} /></div></header>
    <div className="tw-status-path"><span className="done">Acceptée</span><i /><span className={isStarted ? "done" : "active"}>Diagnostic</span><i /><span className={["PENDING_VALIDATION", "COMPLETED"].includes(item.status) ? "done" : ""}>Compte rendu</span><i /><span className={item.status === "COMPLETED" ? "done" : ""}>Clôture</span></div>
    <section className="tw-intervention-hero"><div><small>MISSION A REALISER</small><h3>{item.hive} · {item.incident}</h3><p>{item.summary}</p></div><dl><div><dt>Échéance</dt><dd>{formatDate(item.dueAt)}</dd></div><div><dt>Signaux à contrôler</dt><dd>{item.signals.length}</dd></div></dl></section>
    <div className="tw-detail-grid"><article className="tw-context"><small>CONTEXTE OPERATIONNEL</small><dl><div><dt>Incident source</dt><dd>{item.incident}</dd></div><div><dt>Demande reçue</dt><dd>{formatDate(item.requestedAt)}</dd></div><div><dt>Échéance</dt><dd>{formatDate(item.dueAt)}</dd></div></dl><h3>Signaux fiables à vérifier</h3><ul>{item.signals.map(([label, value, tone]) => <li key={label}><span className={`tw-signal-dot ${tone}`} /><span>{label}</span><strong>{value}</strong></li>)}</ul></article><article className="tw-instructions"><small>CONSIGNES DU SUPERVISEUR</small><p>{item.instruction}</p><button type="button" onClick={onOpenMessages}><MessageSquare size={15} /> Consulter la conversation</button></article></div>
    <section className="tw-action-panel"><header><div><small>REALISATION TERRAIN</small><h3>Actions disponibles</h3><p>Chaque action s’ouvre dans son propre panneau pour préserver la lecture du dossier.</p></div><Wrench size={19} /></header><div className="tw-action-shortcuts">
      {item.status === "ACCEPTED" && <button type="button" className="primary" onClick={() => onOpenPanel("start", item)}><Play size={17} /><span>Démarrer l'intervention</span><small>Confirmer l'arrivée sur site</small></button>}
      {["IN_PROGRESS", "BLOCKED"].includes(item.status) && <button type="button" className="primary" onClick={() => onOpenPanel("diagnosis", item)}><ClipboardCheck size={17} /><span>Diagnostic et action</span><small>Mettre à jour le travail terrain</small></button>}
      {item.status === "IN_PROGRESS" && <button type="button" className="secondary" onClick={() => onOpenPanel("block", item)}><CirclePause size={17} /><span>Signaler un blocage</span><small>Demander une assistance</small></button>}
      {item.status === "BLOCKED" && <button type="button" className="secondary" onClick={() => onOpenPanel("resume", item)}><Play size={17} /><span>Reprendre l'intervention</span><small>Déclarer le blocage résolu</small></button>}
      {["IN_PROGRESS", "BLOCKED", "PENDING_VALIDATION"].includes(item.status) && <button type="button" className="secondary" onClick={() => onOpenPanel("report", item)}><FileText size={17} /><span>Compte rendu</span><small>Préparer la vérification finale</small></button>}
      <button type="button" className="ghost" onClick={onOpenMessages}><MessageSquare size={17} /><span>Message superviseur</span><small>Conserver le contexte de mission</small></button>
    </div>{item.status === "COMPLETED" && <p className="tw-completed"><CheckCircle2 size={17} /> Intervention clôturée et compte rendu validé.</p>}</section>
  </section>;
}

function WorkPanelModal({ panel, onClose, onSubmit }) {
  if (!panel) return null;
  const { mode, item } = panel;
  const config = {
    start: ["Démarrer l'intervention", "Confirmez votre arrivée sur site avant de commencer le diagnostic.", "Démarrer"],
    diagnosis: ["Diagnostic et action", "Documentez la cause identifiée et l’action effectuée sur la ruche.", "Enregistrer le travail"],
    block: ["Signaler un blocage", "Expliquez ce qui empêche la poursuite de l’intervention. Le superviseur sera informé.", "Signaler le blocage"],
    resume: ["Reprendre l'intervention", "Confirmez que les conditions permettent de reprendre le travail terrain.", "Reprendre"],
    report: ["Préparer le compte rendu", "Le superviseur utilisera ce compte rendu pour vérifier le retour à la normale.", "Transmettre le compte rendu"],
  }[mode];
  return <div className="tw-modal-backdrop" role="presentation"><form className="tw-modal tw-work-modal" onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); onSubmit(mode, item, data); }}><button type="button" className="tw-modal-close" onClick={onClose} aria-label="Fermer">×</button><span className="tw-modal-work-icon"><Wrench size={21} /></span><small>INTERVENTION {item.id} · {item.hive}</small><h2>{config[0]}</h2><p>{config[1]}</p>{mode === "diagnosis" && <div className="tw-work-fields"><label>Diagnostic terrain<textarea required name="diagnosis" defaultValue={item.diagnosis} placeholder="Cause probable, contrôles effectués..." /></label><label>Action technique<textarea required name="actionTaken" defaultValue={item.actionTaken} placeholder="Réparation, remplacement ou reconfiguration..." /></label></div>}{mode === "block" && <label>Motif du blocage<textarea required name="reason" placeholder="Pièce manquante, accès impossible, assistance requise..." /></label>}{mode === "report" && <label>Compte rendu terrain<textarea required name="report" defaultValue={item.report || item.actionTaken} placeholder="Action réalisée, résultat des contrôles, pièces remplacées..." /></label>}<footer><button type="button" className="secondary" onClick={onClose}>Annuler</button><button type="submit" className={mode === "block" ? "danger" : "primary"}>{config[2]}</button></footer></form></div>;
}

export default function TechnicianWorkspaceApp() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const [screen, setScreen] = useState("dashboard");
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [declining, setDeclining] = useState(null);
  const [workPanel, setWorkPanel] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace)); }, [workspace]);
  const activeInterventions = workspace.interventions.filter((item) => !["COMPLETED"].includes(item.status));
  const selected = workspace.interventions.find((item) => item.id === selectedId) ?? null;
  const selectedConversation = selectedId ? workspace.conversations[selectedId] ?? [] : [];
  const displayName = user?.full_name || user?.email?.split("@")[0] || "Technicien";
  const navItems = [
    ["dashboard", "Tableau de bord", LayoutDashboard],
    ["requests", "Demandes affectées", Inbox, workspace.requests.length],
    ["interventions", "Centre d'interventions", ClipboardCheck, activeInterventions.length],
    ["messages", "Messages superviseur", MessageSquare],
    ["account", "Compte personnel", Settings],
    ["support", "Support", Headphones],
  ];

  const addConversation = (id, author, text) => setWorkspace((current) => ({ ...current, conversations: { ...current.conversations, [id]: [...(current.conversations[id] ?? []), { at: now(), author, text }] } }));
  const acceptRequest = (request) => {
    const intervention = { ...request, status: "ACCEPTED", diagnosis: "", actionTaken: "", report: "", updates: [{ at: now(), author: "Superviseur", text: "Intervention affectée. Consignes et contexte transmis." }, { at: now(), author: "Technicien", text: "Intervention acceptée. Disponibilité confirmée." }] };
    setWorkspace((current) => ({ ...current, requests: current.requests.filter((item) => item.id !== request.id), interventions: [...current.interventions, intervention], conversations: { ...current.conversations, [request.id]: [{ at: now(), author: "Superviseur", text: `Demande ${request.id} affectée. ${request.instruction}` }, { at: now(), author: "Technicien", text: "Intervention acceptée. Je vous informerai de l'avancement." }] } }));
    setSelectedId(request.id); setScreen("interventions"); setNotice("Intervention acceptée : elle est désormais dans votre centre d'interventions et sa conversation est ouverte.");
  };
  const declineRequest = (request, reason) => { setWorkspace((current) => ({ ...current, requests: current.requests.filter((item) => item.id !== request.id) })); setDeclining(null); setNotice(`Demande ${request.id} refusée. Motif transmis au superviseur : ${reason}.`); };
  const updateIntervention = (id, changes, updateText) => setWorkspace((current) => ({ ...current, interventions: current.interventions.map((item) => item.id === id ? { ...item, ...changes, updates: updateText ? [...item.updates, { at: now(), author: "Technicien", text: updateText }] : item.updates } : item) }));
  const sendMessage = () => { const text = message.trim(); if (!text || !selectedId) return; addConversation(selectedId, "Technicien", text); setMessage(""); };
  const handleLogout = () => { logout(); navigate("/technician-login", { replace: true }); };
  const submitWorkPanel = (mode, item, data) => {
    const actions = {
      start: [{ status: "IN_PROGRESS" }, "Arrivée confirmée. Diagnostic terrain démarré."],
      diagnosis: [{ diagnosis: data.diagnosis, actionTaken: data.actionTaken }, "Diagnostic et action technique enregistrés."],
      block: [{ status: "BLOCKED" }, `Intervention bloquée : ${data.reason}`],
      resume: [{ status: "IN_PROGRESS" }, "Blocage levé. Intervention reprise."],
      report: [{ status: "PENDING_VALIDATION", report: data.report }, "Compte rendu transmis. Vérification demandée au superviseur."],
    };
    const [changes, text] = actions[mode];
    updateIntervention(item.id, changes, text);
    setWorkPanel(null);
    setNotice(text);
  };

  const renderDashboard = () => <><section className="tw-hero"><div><p>POSTE TECHNICIEN</p><h2>Bonjour, {displayName}</h2><span>Un espace de travail calme pour recevoir, préparer et suivre les interventions qui vous sont attribuées.</span><div className="tw-hero-actions"><button type="button" className="primary" onClick={() => setScreen("requests")}><Inbox size={16} /> Voir les demandes</button><button type="button" className="secondary" onClick={() => setScreen("interventions")}><ClipboardCheck size={16} /> Centre d'interventions</button></div></div><aside><span><ShieldCheck size={18} /></span><div><small>STATUT DE POSTE</small><strong>Disponible</strong><p>Coopérative Agadir - Sud</p></div></aside></section>
    <section className="tw-dashboard-metrics"><article><span className="orange"><Inbox size={19} /></span><div><small>Demandes à répondre</small><strong>{workspace.requests.length}</strong><p>à accepter ou refuser</p></div><button type="button" onClick={() => setScreen("requests")} aria-label="Voir les demandes"><ChevronRight size={18} /></button></article><article><span className="blue"><Wrench size={19} /></span><div><small>Interventions actives</small><strong>{activeInterventions.length}</strong><p>dans votre centre</p></div><button type="button" onClick={() => setScreen("interventions")} aria-label="Voir les interventions"><ChevronRight size={18} /></button></article><article><span className="green"><CalendarClock size={19} /></span><div><small>Prochaine échéance</small><strong>{activeInterventions[0] ? formatDate(activeInterventions[0].dueAt) : "Aucune"}</strong><p>selon les missions acceptées</p></div></article></section>
    <section className="tw-dashboard-grid"><article className="tw-dashboard-card tw-incoming"><header><div><small>BOITE D'AFFECTATION</small><h3>Demandes reçues</h3></div><button type="button" onClick={() => setScreen("requests")}>Tout voir <ChevronRight size={14} /></button></header>{workspace.requests.length ? workspace.requests.slice(0, 2).map((request) => <div className="tw-incoming-row" key={request.id}><span className={PRIORITY_META[request.priority][1]}><AlertTriangle size={16} /></span><div><strong>{request.hive} · {request.title}</strong><p>{request.apiary}</p></div><button type="button" onClick={() => acceptRequest(request)}>Accepter</button></div>) : <div className="tw-inline-empty"><CheckCircle2 size={18} /> Aucune demande en attente.</div>}</article><article className="tw-dashboard-card tw-readiness"><header><div><small>PREPARATION TERRAIN</small><h3>Raccourcis utiles</h3></div></header><button type="button" onClick={() => setScreen("messages")}><MessageSquare size={17} /><span>Communication superviseur</span><ChevronRight size={15} /></button><button type="button" onClick={() => setScreen("account")}><Settings size={17} /><span>Compte personnel et sécurité</span><ChevronRight size={15} /></button><button type="button" onClick={() => setSupportOpen(true)}><Headphones size={17} /><span>Contacter le support</span><ChevronRight size={15} /></button></article></section></>;

  const renderRequests = () => <><section className="tw-page-heading"><div><p>BOITE D'AFFECTATION</p><h2>Demandes d'intervention</h2><span>Une demande devient une intervention et ouvre une conversation seulement après votre acceptation.</span></div><span className="tw-heading-count">{workspace.requests.length} en attente</span></section><section className="tw-request-grid">{workspace.requests.length ? workspace.requests.map((request) => <RequestCard key={request.id} request={request} onAccept={acceptRequest} onDecline={setDeclining} />) : <EmptyState icon={Inbox} title="Boîte d'affectation vide">Le superviseur vous notifiera ici lorsqu'une intervention sera assignée.</EmptyState>}</section></>;

  const renderInterventions = () => <><section className="tw-page-heading"><div><p>CENTRE D'INTERVENTIONS</p><h2>Travail terrain</h2><span>Les actions acceptées restent isolées de la supervision globale, avec leur contexte et leur journal.</span></div><button type="button" className="secondary" onClick={() => setScreen("requests")}><Inbox size={16} /> Voir les demandes</button></section><section className="tw-interventions-workspace"><InterventionList items={workspace.interventions} selectedId={selectedId} onSelect={setSelectedId} query={query} onQuery={setQuery} /><InterventionDetail item={selected} onOpenMessages={() => setScreen("messages")} onOpenPanel={(mode, item) => setWorkPanel({ mode, item })} /></section></>;

  const renderMessages = () => <><section className="tw-page-heading"><div><p>COMMUNICATION</p><h2>Messages superviseur</h2><span>Une conversation est rattachée à chaque intervention que vous avez acceptée.</span></div></section>{!workspace.interventions.length ? <EmptyState icon={MessageSquare} title="Aucune conversation active">Acceptez une demande d’intervention pour ouvrir le canal de communication avec le superviseur.</EmptyState> : <section className="tw-message-layout"><aside>{workspace.interventions.map((item) => <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} className={selectedId === item.id ? "selected" : ""}><span><MessageSquare size={16} /></span><div><strong>{item.hive}</strong><small>{item.id}</small></div><Badge value={item.status} /></button>)}</aside><article className="tw-thread"><header><div><small>CONVERSATION D'INTERVENTION</small><h3>{selected?.hive || "Sélectionnez une intervention"}</h3></div>{selected && <button type="button" onClick={() => setScreen("interventions")}>Voir l'intervention <ChevronRight size={14} /></button>}</header><div className="tw-message-list">{selectedConversation.map((entry, index) => <div key={`${entry.at}-${index}`} className={entry.author === "Technicien" ? "mine" : "supervisor"}><span>{entry.author}</span><p>{entry.text}</p><time>{entry.at}</time></div>)}</div>{selected && <div className="tw-message-composer"><textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Écrire au superviseur..." /><button type="button" className="primary" disabled={!message.trim()} onClick={sendMessage}><Send size={16} /> Envoyer</button></div>}</article></section>}</>;

  const renderAccount = () => <ProfilePage />;

  const content = { dashboard: renderDashboard, requests: renderRequests, interventions: renderInterventions, messages: renderMessages, account: renderAccount }[screen]();
  return <div className={`technician-workspace ${sidebarCollapsed ? "tw-menu-minimized" : ""}`}><aside className="tw-sidebar" aria-label="Navigation technicien"><div className="tw-brand"><span><Wrench size={19} /></span><strong>I-BEE</strong></div><button type="button" className="tw-menu-toggle" onClick={() => setSidebarCollapsed((current) => !current)} aria-label={sidebarCollapsed ? "Agrandir le menu" : "Réduire le menu"} title={sidebarCollapsed ? "Agrandir le menu" : "Réduire le menu"}><ChevronRight size={17} /></button><div className="tw-role-card"><small>ESPACE TECHNICIEN</small><strong>Opérations terrain</strong><p>Interventions affectées et actions vérifiées.</p></div><nav>{navItems.map(([id, label, Icon, count]) => <button type="button" key={id} title={sidebarCollapsed ? label : undefined} className={screen === id ? "active" : ""} onClick={() => id === "support" ? setSupportOpen(true) : setScreen(id)}>{createElement(Icon, { size: 17 })}<span>{label}</span>{count > 0 && <em>{count}</em>}</button>)}</nav><div className="tw-scope"><small>PERIMETRE</small><span><MapPin size={14} /> Coopérative affectée</span><strong>Agadir - Sud</strong></div><button type="button" className="tw-account" title={sidebarCollapsed ? "Compte personnel" : undefined} onClick={() => setScreen("account")}><span>{displayName[0]?.toUpperCase() || "T"}</span><div><strong>{displayName}</strong><small>Technicien</small></div><ChevronRight size={17} /></button><button type="button" className="tw-sidebar-logout" title={sidebarCollapsed ? "Déconnexion" : undefined} onClick={() => setLogoutConfirmOpen(true)}><LogOut size={16} /> <span>Déconnexion</span></button></aside><main className="tw-main"><header className="tw-topbar"><div><span>I-BEE <ChevronRight size={14} /> Espace technicien</span><h1>{navItems.find(([id]) => id === screen)?.[1]}</h1></div><div className="tw-topbar-status"><span><i /> Session sécurisée</span><button type="button" onClick={() => setNotice("Les interventions acceptées conservent leur journal et leur conversation dans ce navigateur de démonstration.")}><Bell size={16} /> Informations</button></div></header><div className={`tw-page ${screen === "account" ? "tw-page-account" : ""}`}>{notice && <div className="tw-notice"><CheckCircle2 size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")}>Fermer</button></div>}{content}</div></main>{declining && <div className="tw-modal-backdrop" role="presentation"><form className="tw-modal" onSubmit={(event) => { event.preventDefault(); const reason = new FormData(event.currentTarget).get("reason")?.toString().trim(); if (reason) declineRequest(declining, reason); }}><button type="button" className="tw-modal-close" onClick={() => setDeclining(null)} aria-label="Fermer">×</button><span><AlertTriangle size={21} /></span><h2>Refuser la demande</h2><p>Votre motif sera transmis au superviseur afin qu’il puisse replanifier ou réaffecter la mission.</p><label>Motif du refus<textarea required name="reason" placeholder="Indisponibilité, distance, matériel nécessaire..." /></label><footer><button type="button" className="secondary" onClick={() => setDeclining(null)}>Annuler</button><button type="submit" className="danger">Confirmer le refus</button></footer></form></div>}<WorkPanelModal panel={workPanel} onClose={() => setWorkPanel(null)} onSubmit={submitWorkPanel} />{supportOpen && <SupportModal onClose={() => setSupportOpen(false)} />}{logoutConfirmOpen && <div className="tw-modal-backdrop" role="presentation"><section className="tw-modal tw-logout-modal"><button type="button" className="tw-modal-close" onClick={() => setLogoutConfirmOpen(false)} aria-label="Fermer">×</button><span><LogOut size={21} /></span><h2>Se déconnecter ?</h2><p>Votre session technicien sera fermée sur ce poste.</p><footer><button type="button" className="secondary" onClick={() => setLogoutConfirmOpen(false)}>Rester connecté</button><button type="button" className="danger" onClick={handleLogout}>Se déconnecter</button></footer></section></div>}</div>;
}
