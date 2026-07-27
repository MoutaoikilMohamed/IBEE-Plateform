"use client";

import { createElement, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell, CaretDown, CaretRight, Clock, Cube, Flask, FlowArrow, Gear, House,
  ListChecks, Pulse, ShieldCheck, SlidersHorizontal, WarningCircle, Broadcast
} from "../phosphorShim";
import useAuthStore from "../../../store/useAuthStore";
import useOperationalTechnicianData from "../useOperationalTechnicianData";
import {
  OperationalDecisionsPage,
  OperationalBeekeepersPage,
  OperationalAccountPage,
  OperationalEventPage,
  OperationalGovernancePage,
  OperationalIncidentsPage,
  OperationalPipelinePage,
  OperationalPoliciesPage,
  OperationalSimulationPage,
  OperationalTwinDetailPage,
  OperationalTwinsPage,
} from "../OperationalPages";

const nav = [
  { section: "VUE GLOBALE", items: [["pipeline", "Pipeline IoT", FlowArrow]] },
  { section: "PILIER 1 · CONFIANCE", items: [["governance", "Contrats et sources", Broadcast], ["event", "Détail d'un événement", Pulse], ["incidents", "Incidents techniques", WarningCircle]] },
  { section: "PILIER 2 · DÉCISION", items: [["decisions", "Centre de décisions", ShieldCheck], ["policies", "Politiques DMN", ListChecks]] },
  { section: "PILIER 3 · EXPLOITATION", items: [["twins", "Operational Twins", Cube], ["twin", "Ruche opérationnelle", House], ["simulation", "Simulation", SlidersHorizontal]] },
  { section: "COMPTE", items: [["apiculteurs", "Apiculteurs suivis", House], ["account", "Compte et paramètres", Gear]] },
];

const pages = {
  pipeline: OperationalPipelinePage,
  event: OperationalEventPage,
  governance: OperationalGovernancePage,
  incidents: OperationalIncidentsPage,
  decisions: OperationalDecisionsPage,
  policies: OperationalPoliciesPage,
  twins: OperationalTwinsPage,
  twin: OperationalTwinDetailPage,
  simulation: OperationalSimulationPage,
  apiculteurs: OperationalBeekeepersPage,
  account: OperationalAccountPage,
};

function renderNavIcon(icon, active) {
  return createElement(icon, { size: 18, weight: active ? "fill" : "regular" });
}

export default function AppShell() {
  const [screen, setScreen] = useState("pipeline");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedHiveId, setSelectedHiveId] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const technicianData = useOperationalTechnicianData();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const Page = pages[screen];
  const title = useMemo(() => nav.flatMap(g => g.items).find(i => i[0] === screen)?.[1] || "I-BEE", [screen]);
  const breadcrumbs = [title];
  const displayName = user?.email?.split("@")[0] || "Superviseur";
  const handleLogout = () => {
    logout();
    navigate("/technician-login", { replace: true });
  };
  const openTwin = (hiveId) => {
    setSelectedHiveId(hiveId ?? null);
    setScreen("twin");
  };
  const openEvent = (sourceEventId = null) => {
    setSelectedEventId(sourceEventId);
    setScreen("event");
  };
  return <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
    <aside className="sidebar" aria-label="Navigation superviseur">
      <div className="brand"><span className="brand-mark"><Cube size={22} weight="fill"/></span><strong>I-BEE</strong><button type="button" className="collapse-btn" onClick={() => setSidebarCollapsed((current) => !current)} aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed ? "Ouvrir le menu" : "Réduire le menu"} title={sidebarCollapsed ? "Ouvrir le menu" : "Réduire le menu"}><CaretRight size={14}/></button></div>
      <div className="coop-card"><small>COOPÉRATIVE</small><strong>Mohamed Moutaoikil</strong></div>
      <nav>{nav.map(group => <div className="nav-group" key={group.section}><small className="nav-section">{group.section}</small>{group.items.map(([id, label, icon]) => <button className={screen === id ? "active" : ""} key={id} onClick={() => setScreen(id)} title={sidebarCollapsed ? label : undefined} aria-label={label}>{renderNavIcon(icon, screen === id)}<span>{label}</span>{id === "incidents" && (technicianData.summary?.incidents_open ?? 0) > 0 && <em>{technicianData.summary.incidents_open}</em>}</button>)}</div>)}</nav>
      <button className="sidebar-user" onClick={handleLogout}>
        <span className="avatar">{displayName[0]?.toUpperCase() || "T"}</span>
        <span><strong>{displayName}</strong><small>Superviseur</small></span>
        <CaretRight/>
      </button>
    </aside>
    <main><div className="topbar"><div className="mobile-brand"><span className="brand-mark"><Cube size={18}/></span>I-BEE</div><span className="breadcrumb">I-BEE {breadcrumbs.map((item) => <span className="breadcrumb-item" key={item}><CaretRight/> {item}</span>)}</span><div className="top-actions"><button className="icon-btn"><Bell size={18}/><i/></button><div className="date"><Clock size={17}/> Etat operationnel</div><button className="hive-select">Ruche 1 <CaretDown/></button></div></div><div className="page-content"><Page go={setScreen} data={technicianData} user={user} onLogout={handleLogout} selectedHiveId={selectedHiveId} selectedEventId={selectedEventId} openTwin={openTwin} openEvent={openEvent}/></div></main>
  </div>;
}
