"use client";

import { createElement, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  CaretRight,
  Clock,
  Cube,
  Gear,
  House,
  ListChecks,
  Pulse,
  SlidersHorizontal,
} from "../phosphorShim";

import useAuthStore from "../../../store/useAuthStore";
import useOperationalSupervisionData from "../useOperationalSupervisionData";
import SupervisorCoordinationPage from "../../../features/coordination/SupervisorCoordinationPage";
import BiologicalProfilesPage from "../BiologicalProfilesPage";
import BiologicalObservationCenterPage from "../BiologicalObservationCenterPage";
import ThreeDReadinessGate from "../../../features/operationalTwin/ThreeDReadinessGate";

import {
  OperationalDashboardPage,
  OperationalBeekeepersPage,
  OperationalAccountPage,
  OperationalNotificationsPage,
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
    ],
  },
  {
    section: "OBSERVATIONS",
    items: [
      {
        id: "biological-observations",
        label: "Centre des observations",
        icon: Pulse,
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

const pages = {
  notifications: OperationalNotificationsPage,
  coordination: SupervisorCoordinationPage,
  dashboard: OperationalDashboardPage,
  twins: OperationalTwinsPage,
  twin: OperationalTwinDetailPage,
  simulation: OperationalSimulationPage,
  "biological-observations": BiologicalObservationCenterPage,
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
  return supervisionNav
    .flatMap((group) => group.items)
    .find((item) => item.id === screen);
}

export default function AppShell() {
  /*
   * Le superviseur arrive d'abord sur la supervision métier,
   * et non sur le pipeline technique.
   */
  const [screen, setScreen] = useState("dashboard");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [selectedHiveId, setSelectedHiveId] = useState(null);
  const [threeDGateOpen, setThreeDGateOpen] = useState(false);
  const [twinsLaunchMode, setTwinsLaunchMode] = useState("list");
  const [twinsLaunchToken, setTwinsLaunchToken] = useState(0);

  const supervisionData = useOperationalSupervisionData();

  const navigate = useNavigate();

  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const Page = pages[screen] ?? OperationalDashboardPage;
  const currentNavigation = supervisionNav;

  const title = useMemo(() => {
    if (screen === "twin") {
      return "Détail de la ruche";
    }

    return findNavigationItem(screen)?.label ?? "I-BEE";
  }, [screen]);

  const breadcrumbs = ["Supervision opérationnelle", title];

  const displayName =
    user?.name ||
    user?.email?.split("@")[0] ||
    "Superviseur";

  const goToScreen = (nextScreen) => {
    if (!pages[nextScreen]) {
      return;
    }

    if (nextScreen === "twins") {
      setTwinsLaunchMode("list");
      setTwinsLaunchToken((current) => current + 1);
    }

    setScreen(nextScreen);
  };

  const open3DSupervision = useCallback(() => {
    setThreeDGateOpen(true);
  }, []);

  const resolve3DSupervision = useCallback(({ mode }) => {
    setThreeDGateOpen(false);
    setTwinsLaunchMode(mode === "3d" ? "3d" : "list");
    setTwinsLaunchToken((current) => current + 1);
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
    setScreen("twin");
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
            <div className="date">
              <Clock size={17} />

              Supervision opérationnelle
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
            openTwin={openTwin}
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
