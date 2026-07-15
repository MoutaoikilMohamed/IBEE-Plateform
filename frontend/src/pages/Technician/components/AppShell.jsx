"use client";

import { createElement, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell, BracketsCurly, CaretDown, CaretRight, Clock, Cube, FileText,
  Flask, FlowArrow, House, ListChecks, Pulse, ShieldCheck,
  SlidersHorizontal, TreeStructure, WarningCircle, Broadcast
} from "../phosphorShim";
import useAuthStore from "../../../store/useAuthStore";
import PipelinePage from "../PipelinePage";
import SourcesPage from "../SourcesPage";
import SourceDetailPage from "../SourceDetailPage";
import AdaptersPage from "../AdaptersPage";
import MappingPage from "../MappingPage";
import ValidationPage from "../ValidationPage";
import FlowDetailPage from "../FlowDetailPage";
import RulesPage from "../RulesPage";
import LabPage from "../LabPage";
import SuspiciousPage from "../SuspiciousPage";
import TwinsPage from "../TwinsPage";
import TwinPage from "../TwinPage";
import SimulationPage from "../SimulationPage";
import ReportsPage from "../ReportsPage";
import useTechnicianData from "../useTechnicianData";

const nav = [
  { section: "VUE GLOBALE", items: [["pipeline", "Pipeline IoT", FlowArrow]] },
  { section: "PILIER 1", items: [["sources", "Sources IoT", Broadcast], ["adapters", "Adapters", TreeStructure], ["mapping", "Mapping", BracketsCurly]] },
  { section: "PILIER 2", items: [["validation", "Centre de validation", ShieldCheck], ["flow-detail", "Traçabilité", Pulse], ["rules", "Règles", ListChecks], ["lab", "Laboratoire JSON", Flask], ["suspicious", "Mesures suspectes", WarningCircle]] },
  { section: "PILIER 3", items: [["twins", "Digital Twins", Cube], ["twin", "Ruche 1", House], ["simulation", "Simulation", SlidersHorizontal]] },
  { section: "QUALITÉ", items: [["reports", "Rapports de tests", FileText]] },
];

const pages = {
  pipeline: PipelinePage, sources: SourcesPage, "source-detail": SourceDetailPage,
  adapters: AdaptersPage, mapping: MappingPage, validation: ValidationPage,
  "flow-detail": FlowDetailPage, rules: RulesPage, lab: LabPage,
  suspicious: SuspiciousPage, twins: TwinsPage, twin: TwinPage,
  simulation: SimulationPage, reports: ReportsPage,
};

function renderNavIcon(icon, active) {
  return createElement(icon, { size: 18, weight: active ? "fill" : "regular" });
}

export default function AppShell() {
  const [screen, setScreen] = useState("pipeline");
  const [selectedHiveId, setSelectedHiveId] = useState(null);
  const [selectedAdapterId, setSelectedAdapterId] = useState("chirpstack");
  const [selectedTracePublicId, setSelectedTracePublicId] = useState(null);
  const technicianData = useTechnicianData();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const Page = pages[screen];
  const title = useMemo(() => nav.flatMap(g => g.items).find(i => i[0] === screen)?.[1] || "I-BEE", [screen]);
  const breadcrumbs = screen === "source-detail"
    ? ["Sources IoT", "ChirpStack EU868"]
    : [title];
  const displayName = user?.email?.split("@")[0] || "Technicien";
  const handleLogout = () => {
    logout();
    navigate("/technician-login", { replace: true });
  };
  const openTwin = (hiveId) => {
    setSelectedHiveId(hiveId ?? null);
    setScreen("twin");
  };
  const openMapping = (adapterId = "chirpstack") => {
    setSelectedAdapterId(adapterId);
    setScreen("mapping");
  };
  const openTrace = (publicId = null) => {
    setSelectedTracePublicId(publicId);
    setScreen("flow-detail");
  };
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Cube size={22} weight="fill"/></span><strong>I-BEE</strong><button className="collapse-btn"><CaretRight size={14}/></button></div>
      <div className="coop-card"><small>COOPÉRATIVE</small><strong>Mohamed Moutaoikil</strong></div>
      <nav>{nav.map(group => <div className="nav-group" key={group.section}><small className="nav-section">{group.section}</small>{group.items.map(([id, label, icon]) => <button className={screen === id || (screen === "source-detail" && id === "sources") ? "active" : ""} key={id} onClick={() => { if (id === "flow-detail") setSelectedTracePublicId(null); setScreen(id); }}>{renderNavIcon(icon, screen === id)}<span>{label}</span>{id === "suspicious" && technicianData.candidates.length > 0 && <em>{technicianData.candidates.length}</em>}</button>)}</div>)}</nav>
      <button className="sidebar-user" onClick={handleLogout}>
        <span className="avatar">{displayName[0]?.toUpperCase() || "T"}</span>
        <span><strong>{displayName}</strong><small>Technician</small></span>
        <CaretRight/>
      </button>
    </aside>
    <main><div className="topbar"><div className="mobile-brand"><span className="brand-mark"><Cube size={18}/></span>I-BEE</div><span className="breadcrumb">I-BEE {breadcrumbs.map((item) => <span className="breadcrumb-item" key={item}><CaretRight/> {item}</span>)}</span><div className="top-actions"><button className="icon-btn"><Bell size={18}/><i/></button><div className="date"><Clock size={17}/> 13 juillet 2026 · 10:42</div><button className="hive-select">Ruche 1 <CaretDown/></button></div></div><div className="page-content"><Page go={setScreen} data={technicianData} selectedHiveId={selectedHiveId} openTwin={openTwin} selectedAdapterId={selectedAdapterId} openMapping={openMapping} selectedTracePublicId={selectedTracePublicId} openTrace={openTrace}/></div></main>
  </div>;
}
