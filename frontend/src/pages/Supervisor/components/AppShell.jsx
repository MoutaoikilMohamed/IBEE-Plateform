"use client";

import { createElement, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  Bell,
  Broadcast,
  CaretRight,
  Clock,
  Cube,
  FlowArrow,
  Gear,
  House,
  ListChecks,
  Pulse,
  ShieldCheck,
  SlidersHorizontal,
  WarningCircle,
} from "../phosphorShim";

import useAuthStore from "../../../store/useAuthStore";
import useOperationalSupervisionData from "../useOperationalSupervisionData";
import SupervisorCoordinationPage from "../../../features/coordination/SupervisorCoordinationPage";
import BiologicalProfilesPage from "../BiologicalProfilesPage";
import OperationalDecisionCenterPage from "../OperationalDecisionCenterPage";
import OperationalRulesReferencePage from "../OperationalRulesReferencePage";
import ThreeDReadinessGate from "../../../features/operationalTwin/ThreeDReadinessGate";

import {
  OperationalDashboardPage,
  OperationalBeekeepersPage,
  OperationalAccountPage,
  OperationalEventPage,
  OperationalGovernancePage,
  OperationalIncidentsPage,
  OperationalNotificationsPage,
  OperationalPipelinePage,
  OperationalPoliciesPage,
  OperationalSimulationPage,
  OperationalTwinDetailPage,
  OperationalTwinsPage,
} from "../OperationalPages";

/**
 * Espace métier principal du superviseur.
 *
 * La supervision globale et le détail d'une ruche restent accessibles
 * séparément afin de ne pas masquer la vue opérationnelle détaillée.
 */
const supervisionNav = [
  {
    section: "VUE D’ENSEMBLE",
    items: [
      {
        id: "dashboard",
        label: "Tableau de bord",
        icon: Pulse,
      },
      {
        id: "twins",
        label: "Supervision des ruchers",
        icon: Cube,
      },
      {
        id: "twin",
        label: "Ruche opérationnelle",
        icon: House,
      },
      {
        id: "notifications",
        label: "Notifications",
        icon: Bell,
      },
    ],
  },
  {
    section: "COORDINATION",
    items: [
      {
        id: "rules-reference",
        label: "Référentiel des règles",
        icon: ListChecks,
      },
      {
        id: "decisions",
        label: "Centre de décisions",
        icon: ShieldCheck,
      },
    ],
  },
  {
    section: "ANALYSE",
    items: [
      {
        id: "simulation",
        label: "Simulation",
        icon: SlidersHorizontal,
      },
      {
        id: "biological-profiles",
        label: "Profils biologiques",
        icon: ListChecks,
      },
    ],
  },
  {
    section: "COOPÉRATIVE",
    items: [
      {
        id: "apiculteurs",
        label: "Apiculteurs suivis",
        icon: House,
      },
    ],
  },
  {
    section: "COMPTE",
    items: [
      {
        id: "account",
        label: "Compte et paramètres",
        icon: Gear,
      },
    ],
  },
];

/**
 * Espace secondaire destiné à l'investigation technique.
 */
const diagnosticNav = [
  {
    section: "SANTÉ DU SYSTÈME",
    items: [
      {
        id: "pipeline",
        label: "Santé du pipeline",
        icon: FlowArrow,
      },
      {
        id: "incidents",
        label: "Incidents techniques",
        icon: WarningCircle,
        badge: "technicalIncidents",
      },
    ],
  },
  {
    section: "FLUX ET DONNÉES",
    items: [
      {
        id: "governance",
        label: "Sources IoT et contrats",
        icon: Broadcast,
      },
      {
        id: "event",
        label: "Événements IoT",
        icon: Pulse,
      },
    ],
  },
  {
    section: "TRAITEMENT",
    items: [
      {
        id: "policies",
        label: "Règles décisionnelles",
        icon: ListChecks,
      },
    ],
  },
];

const navigationByWorkspace = {
  supervision: supervisionNav,
  diagnostic: diagnosticNav,
};

const technicalScreens = new Set([
  "pipeline",
  "governance",
  "event",
  "incidents",
  "policies",
]);

const pages = {
  pipeline: OperationalPipelinePage,
  event: OperationalEventPage,
  governance: OperationalGovernancePage,
  incidents: OperationalIncidentsPage,
  notifications: OperationalNotificationsPage,
  decisions: OperationalDecisionCenterPage,
  "rules-reference": OperationalRulesReferencePage,
  coordination: SupervisorCoordinationPage,
  dashboard: OperationalDashboardPage,
  policies: OperationalPoliciesPage,
  twins: OperationalTwinsPage,
  twin: OperationalTwinDetailPage,
  simulation: OperationalSimulationPage,
  "biological-profiles": BiologicalProfilesPage,
  apiculteurs: OperationalBeekeepersPage,
  account: OperationalAccountPage,
};

function renderNavIcon(icon, active) {
  return createElement(icon, {
    size: 18,
    weight: active ? "fill" : "regular",
  });
}

function findNavigationItem(screen) {
  const allGroups = [
    ...supervisionNav,
    ...diagnosticNav,
  ];

  return allGroups
    .flatMap((group) => group.items)
    .find((item) => item.id === screen);
}

export default function AppShell() {
  /*
   * Le superviseur arrive d'abord sur la supervision métier,
   * et non sur le pipeline technique.
   */
  const [workspace, setWorkspace] = useState("supervision");
  const [screen, setScreen] = useState("dashboard");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedHiveId, setSelectedHiveId] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [threeDGateOpen, setThreeDGateOpen] = useState(false);
  const [twinsLaunchMode, setTwinsLaunchMode] = useState("list");
  const [twinsLaunchToken, setTwinsLaunchToken] = useState(0);

  const supervisionData = useOperationalSupervisionData();

  const navigate = useNavigate();

  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const Page = pages[screen] ?? OperationalDashboardPage;
  const currentNavigation = navigationByWorkspace[workspace];

  const title = useMemo(() => {
    if (screen === "twin") {
      return "Détail de la ruche";
    }

    return findNavigationItem(screen)?.label ?? "I-BEE";
  }, [screen]);

  const breadcrumbs = [
    workspace === "supervision"
      ? "Supervision opérationnelle"
      : "Diagnostic technique",
    title,
  ];

  const displayName =
    user?.name ||
    user?.email?.split("@")[0] ||
    "Superviseur";

  const technicalIncidentCount = Number(
    supervisionData.summary?.incidents_open || 0,
  );

  /**
   * Centralise toute navigation afin de maintenir la cohérence
   * entre la page affichée et l'espace actif.
   */
  const goToScreen = (nextScreen) => {
    if (!pages[nextScreen]) {
      return;
    }

    if (nextScreen === "twins") {
      setTwinsLaunchMode("list");
      setTwinsLaunchToken((current) => current + 1);
    }

    setWorkspace(
      technicalScreens.has(nextScreen)
        ? "diagnostic"
        : "supervision",
    );

    setScreen(nextScreen);
  };

  const changeWorkspace = (nextWorkspace) => {
    setWorkspace(nextWorkspace);

    setScreen(
      nextWorkspace === "supervision"
        ? "dashboard"
        : "pipeline",
    );
  };

  const open3DSupervision = useCallback(() => {
    setThreeDGateOpen(true);
  }, []);

  const resolve3DSupervision = useCallback(({ mode }) => {
    setThreeDGateOpen(false);
    setTwinsLaunchMode(mode === "3d" ? "3d" : "list");
    setTwinsLaunchToken((current) => current + 1);
    setWorkspace("supervision");
    setScreen("twins");
  }, []);

  const handleLogout = () => {
    logout();

    navigate("/supervisor-login", {
      replace: true,
    });
  };

  const openTwin = (hiveId) => {
    setSelectedHiveId(hiveId ?? null);
    setWorkspace("supervision");
    setScreen("twin");
  };

  const openEvent = (sourceEventId = null) => {
    setSelectedEventId(sourceEventId);
    setWorkspace("diagnostic");
    setScreen("event");
  };

  const getBadgeValue = (item) => {
    if (item.badge === "technicalIncidents") {
      return technicalIncidentCount;
    }

    return 0;
  };

  return (
    <div
      className={`app-shell ${
        sidebarCollapsed ? "sidebar-collapsed" : ""
      }`}
    >
      <aside
        className="sidebar"
        aria-label="Navigation superviseur"
      >
        <div className="brand">
          <span className="brand-mark">
            <Cube size={22} weight="fill" />
          </span>

          <strong>I-BEE</strong>

          <button
            type="button"
            className="collapse-btn"
            onClick={() =>
              setSidebarCollapsed((current) => !current)
            }
            aria-expanded={!sidebarCollapsed}
            aria-label={
              sidebarCollapsed
                ? "Ouvrir le menu"
                : "Réduire le menu"
            }
            title={
              sidebarCollapsed
                ? "Ouvrir le menu"
                : "Réduire le menu"
            }
          >
            <CaretRight size={14} />
          </button>
        </div>

        <div className="coop-card">
          <small>COOPÉRATIVE</small>
          <strong>Mohamed Moutaoikil</strong>
        </div>

        <div
          className="workspace-switcher"
          role="group"
          aria-label="Choisir un espace de travail"
        >
          <button
            type="button"
            className={
              workspace === "supervision" ? "active" : ""
            }
            aria-pressed={workspace === "supervision"}
            onClick={() => changeWorkspace("supervision")}
            title="Supervision opérationnelle"
          >
            <House size={17} />
            <span>Supervision</span>
          </button>

          <button
            type="button"
            className={
              workspace === "diagnostic" ? "active" : ""
            }
            aria-pressed={workspace === "diagnostic"}
            onClick={() => changeWorkspace("diagnostic")}
            title="Diagnostic technique"
          >
            <FlowArrow size={17} />
            <span>Diagnostic</span>
          </button>
        </div>

        <nav>
          {currentNavigation.map((group) => (
            <div
              className="nav-group"
              key={group.section}
            >
              <small className="nav-section">
                {group.section}
              </small>

              {group.items.map((item) => {
                const active = screen === item.id;
                const badgeValue = getBadgeValue(item);

                return (
                  <button
                    type="button"
                    className={active ? "active" : ""}
                    key={item.id}
                    onClick={() => goToScreen(item.id)}
                    title={
                      sidebarCollapsed
                        ? item.label
                        : undefined
                    }
                    aria-label={item.label}
                    aria-current={
                      active ? "page" : undefined
                    }
                  >
                    {renderNavIcon(item.icon, active)}

                    <span>{item.label}</span>

                    {badgeValue > 0 && (
                      <em>
                        {badgeValue > 99
                          ? "99+"
                          : badgeValue}
                      </em>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <button
          type="button"
          className="sidebar-user"
          onClick={handleLogout}
          title="Se déconnecter"
        >
          <span className="avatar">
            {displayName[0]?.toUpperCase() || "S"}
          </span>

          <span>
            <strong>{displayName}</strong>
            <small>Superviseur</small>
          </span>

          <CaretRight />
        </button>
      </aside>

      <main>
        <div className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">
              <Cube size={18} />
            </span>
            I-BEE
          </div>

          <span className="breadcrumb">
            <span>I-BEE</span>

            {breadcrumbs.map((item) => (
              <span
                className="breadcrumb-item"
                key={item}
              >
                <CaretRight />
                <span>{item}</span>
              </span>
            ))}
          </span>

          <div className="top-actions">
            <button
              className={`icon-btn top-notification-btn ${
                screen === "notifications" ? "active" : ""
              }`}
              type="button"
              onClick={() => goToScreen("notifications")}
              aria-label="Ouvrir les notifications"
              title="Notifications"
            >
              <Bell size={18} />

              {technicalIncidentCount > 0 && (
                <i>
                  {technicalIncidentCount > 9
                    ? "9+"
                    : technicalIncidentCount}
                </i>
              )}
            </button>

            <div className="date">
              <Clock size={17} />

              {workspace === "supervision"
                ? "Supervision opérationnelle"
                : "Diagnostic technique"}
            </div>
          </div>
        </div>

        <div className="page-content">
          <Page
            go={goToScreen}
            data={supervisionData}
            user={user}
            onLogout={handleLogout}
            selectedHiveId={selectedHiveId}
            selectedEventId={selectedEventId}
            openTwin={openTwin}
            openEvent={openEvent}
            open3DSupervision={open3DSupervision}
            initialPresentationMode={twinsLaunchMode}
            presentationLaunchToken={twinsLaunchToken}
          />
        </div>
      </main>

      <ThreeDReadinessGate
        open={threeDGateOpen}
        onClose={() => setThreeDGateOpen(false)}
        onResolved={resolve3DSupervision}
      />
    </div>
  );
}
