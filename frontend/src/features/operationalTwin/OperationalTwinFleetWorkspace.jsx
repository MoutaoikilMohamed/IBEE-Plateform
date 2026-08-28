import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Maximize2,
  Radio,
  RotateCcw,
  Users,
} from "lucide-react";

import OperationalFleetScene from "../twin3d/OperationalFleetScene";
import "./operationalTwinFleetWorkspace.css";

const ATTENTION_STATES = new Set([
  "DEGRADED",
  "WARNING",
  "CRITICAL",
]);

// Paramètre d'affichage uniquement : les événements restent persistés
// indépendamment de cette fenêtre de mise en avant visuelle.
const RECENT_CHANGE_WINDOW_MINUTES = 30;
const RECENT_CHANGE_WINDOW_MS = RECENT_CHANGE_WINDOW_MINUTES * 60 * 1000;

const DIRECTORY_DEFAULT_WIDTH = 320;
const DIRECTORY_MIN_WIDTH = 280;
const DIRECTORY_NORMAL_MAX_WIDTH = 480;
const DIRECTORY_FULLSCREEN_MAX_WIDTH = 680;

const ANALYTICS_DEFAULT_WIDTH = 300;
const ANALYTICS_MIN_WIDTH = 270;
const ANALYTICS_NORMAL_MAX_WIDTH = 430;
const ANALYTICS_FULLSCREEN_MAX_WIDTH = 560;

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function severityClass(value) {
  const state = String(value || "").toUpperCase();

  if (state === "CRITICAL") {
    return "critical";
  }

  if (state === "WARNING" || state === "DEGRADED") {
    return "warning";
  }

  return "normal";
}

function displayTime(value) {
  if (!value) {
    return "--:--";
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "--:--";
  }

  const moroccoTime = new Date(parsed.getTime() + 2 * 60 * 60 * 1000);

  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(moroccoTime);
}

function stateLabel(value) {
  const state = String(value || "NORMAL").toUpperCase();
  if (state === "CRITICAL") return "Critique";
  if (state === "WARNING" || state === "DEGRADED") return "À surveiller";
  return "Normal";
}

function eventTimestamp(event) {
  const value = event?.projected_at || event?.observed_at;
  const parsed = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

function reasonLabel(reasonCodes = []) {
  const reason = Array.isArray(reasonCodes) ? reasonCodes[0] : reasonCodes;
  if (!reason) return "Aucune cause prioritaire";

  const labels = {
    NO_POWER: "Alimentation indisponible",
    BACKUP_POWER: "Fonctionnement sur secours",
    MAIN_WITHOUT_BACKUP: "Secours indisponible",
    ENERGY_SIGNAL_UNKNOWN: "Signal alimentation indisponible",
    MOVED_INSIDE_AREA: "Déplacement dans la zone",
    OUTSIDE_ALLOWED_AREA: "Hors zone autorisée",
    POSITION_INCONSISTENT: "Position incohérente",
    POSITION_SIGNAL_UNKNOWN: "Signal position indisponible",
    OPEN_DURATION_UNKNOWN: "Couvercle ouvert · durée inconnue",
    OPEN_RECENTLY: "Couvercle récemment ouvert",
    OPEN_PROLONGED: "Ouverture prolongée",
    OPEN_CRITICAL: "Ouverture critique",
    LID_SIGNAL_UNKNOWN: "Signal couvercle indisponible",
    OBSERVATION_RECUE: "Observation reçue",
  };

  return labels[String(reason)] || String(reason).replaceAll("_", " ").toLowerCase();
}

export default function OperationalTwinFleetWorkspace({
  twins = [],
  beekeeper,
  severity = "ALL",
  query = "",
  beekeeperOf,
  apiaryOf,
  onBeekeeperChange,
  onSeverityChange,
  onQueryChange,
  onSelectHive,
  onExpand,
  fullscreen = false,
  hideBeekeeperFilter = false,
}) {
  const [isDirectoryCollapsed, setIsDirectoryCollapsed] =
    useState(false);

  const [isAnalyticsCollapsed, setIsAnalyticsCollapsed] =
    useState(false);

  const [clockNow, setClockNow] = useState(() => Date.now());
  const [demoObservationByHive, setDemoObservationByHive] = useState({});
  const [demoStateChange, setDemoStateChange] = useState(null);

  const [directoryWidth, setDirectoryWidth] = useState(
    DIRECTORY_DEFAULT_WIDTH,
  );

  const [analyticsWidth, setAnalyticsWidth] = useState(
    ANALYTICS_DEFAULT_WIDTH,
  );

  const [resizingPanel, setResizingPanel] = useState(null);
  const workspaceRef = useRef(null);
  const stageRef = useRef(null);
  const resizeAbortRef = useRef(null);
  const demoObservationTimerRef = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockNow(Date.now());
    }, 30000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const workspace = workspaceRef.current;

    if (!workspace || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    let animationFrame = null;

    const notifySceneResize = () => {
      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }

      animationFrame = requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
    };

    const observer = new ResizeObserver(notifySceneResize);
    observer.observe(workspace);

    if (stageRef.current) {
      observer.observe(stageRef.current);
    }

    notifySceneResize();

    return () => {
      observer.disconnect();

      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, []);

  useEffect(() => {
    const firstFrame = requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));

      requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
    });

    return () => cancelAnimationFrame(firstFrame);
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      resizeAbortRef.current?.abort();
      window.clearTimeout(demoObservationTimerRef.current);
      document.body.classList.remove("fleet-panel-is-resizing");
    };
  }, []);
  const resolveApiary = apiaryOf || beekeeperOf;

  const apiaryNames = useMemo(
    () =>
      [...new Set(twins.map(resolveApiary).filter(Boolean))].sort(
        (first, second) =>
          first.localeCompare(second, "fr"),
      ),
    [twins, resolveApiary],
  );

  const normalizedQuery = query
    .trim()
    .toLocaleLowerCase("fr");

  const visibleTwins = useMemo(
    () =>
      twins
        .filter(
          (twin) =>
            beekeeper === "all" ||
            resolveApiary(twin) === beekeeper,
        )
        .filter(
          (twin) =>
            severity === "ALL" ||
            String(twin.global_severity || "").toUpperCase() ===
              severity,
        )
        .filter((twin) => {
          if (!normalizedQuery) {
            return true;
          }

          return [
            twin.hive_name,
            resolveApiary(twin),
            twin.global_severity,
          ]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("fr")
            .includes(normalizedQuery);
        }),
    [
      twins,
      beekeeper,
      severity,
      normalizedQuery,
      resolveApiary,
    ],
  );

  const severityCounts = visibleTwins.reduce(
    (counts, twin) => {
      counts[severityClass(twin.global_severity)] += 1;
      return counts;
    },
    {
      normal: 0,
      warning: 0,
      critical: 0,
    },
  );

  const attentionCount = visibleTwins.filter((twin) =>
    ATTENTION_STATES.has(
      String(twin.global_severity || "").toUpperCase(),
    ),
  ).length;

  const latestProjection = visibleTwins
    .map((twin) => twin.last_projected_at)
    .filter(Boolean)
    .sort()
    .at(-1);

  const triggerObservationBadge = (twin) => {
    const targetTwin = twin || visibleTwins.find(
      (item) => String(item.hive_name || "").replaceAll(" ", "").toLowerCase() === "ruche01",
    ) || visibleTwins[0];

    if (!targetTwin) return;

    window.clearTimeout(demoObservationTimerRef.current);
    setDemoObservationByHive({});
    setDemoStateChange(null);

    demoObservationTimerRef.current = window.setTimeout(() => {
      const observationTimestamp = targetTwin.last_projected_at || targetTwin.last_observed_at;
      const transitionDate = new Date(observationTimestamp);
      const transitionTimestamp = Number.isNaN(transitionDate.getTime())
        ? observationTimestamp
        : new Date(transitionDate.getTime() + (8 * 60 * 1000)).toISOString();

      setDemoObservationByHive({
        [targetTwin.hive_id]: {
          severity: targetTwin.global_severity,
          timestamp: observationTimestamp,
        },
      });
      setDemoStateChange({
        id: `demo-observation-${targetTwin.hive_id}`,
        hive_id: targetTwin.hive_id,
        hive_name: targetTwin.hive_name,
        previous_value: "WARNING",
        new_value: "NORMAL",
        reason_codes: ["OBSERVATION_RECUE"],
        projected_at: transitionTimestamp,
      });
    }, 2000);
  };

  const acknowledgeDemoObservation = (hiveId) => {
    setDemoObservationByHive((current) => {
      if (!(hiveId in current)) return current;
      const next = { ...current };
      delete next[hiveId];
      return next;
    });
  };


  const stateChanges = useMemo(
    () => visibleTwins
      .flatMap((twin) => (twin.events || [])
        .filter((event) => event.event_type === "GLOBAL_SEVERITY_CHANGED")
        .map((event) => ({
          ...event,
          hive_id: twin.hive_id,
          hive_name: twin.hive_name,
        })))
      .sort((left, right) => eventTimestamp(right) - eventTimestamp(left)),
    [visibleTwins],
  );

  const recentStateChanges = useMemo(
    () => stateChanges.filter((change) => {
      const eventTime = eventTimestamp(change);
      return eventTime > 0 && clockNow - eventTime <= RECENT_CHANGE_WINDOW_MS;
    }),
    [clockNow, stateChanges],
  );

  const recentObservationActivities = useMemo(
    () => visibleTwins
      .filter((twin) => twin.last_biological_observation_id && twin.last_projected_at)
      .map((twin) => ({
        id: `observation-${twin.hive_id}-${twin.last_biological_observation_id}`,
        hive_id: twin.hive_id,
        hive_name: twin.hive_name,
        previous_value: twin.global_severity,
        new_value: twin.global_severity,
        severity: twin.global_severity,
        reason_codes: ["OBSERVATION_RECUE"],
        projected_at: twin.last_projected_at,
      }))
      .filter((activity) => clockNow - eventTimestamp(activity) <= RECENT_CHANGE_WINDOW_MS),
    [clockNow, visibleTwins],
  );

  const effectiveRecentStateChanges = useMemo(
    () => demoStateChange ? [demoStateChange, ...recentStateChanges] : recentStateChanges,
    [demoStateChange, recentStateChanges],
  );

  const recentChangeByHive = useMemo(() => {
    const byHive = {};
    effectiveRecentStateChanges.forEach((change) => {
      const key = String(change.hive_id);
      if (!byHive[key]) byHive[key] = change;
    });
    return byHive;
  }, [effectiveRecentStateChanges]);

  const displayedStateChanges = useMemo(
    () => {
      const activities = [...effectiveRecentStateChanges];

      recentObservationActivities.forEach((activity) => {
        const alreadyRepresented = activities.some(
          (change) => String(change.hive_id) === String(activity.hive_id)
            && eventTimestamp(change) >= eventTimestamp(activity),
        );

        if (!alreadyRepresented) activities.push(activity);
      });

      return (activities.length ? activities : stateChanges)
        .sort((left, right) => eventTimestamp(right) - eventTimestamp(left))
        .slice(0, 5);
    },
    [effectiveRecentStateChanges, recentObservationActivities, stateChanges],
  );
  const displayedLatestProjection = demoStateChange?.projected_at || latestProjection;

  const workspaceClassName = [
    "operational-twin-workspace",
    fullscreen ? "is-fullscreen" : "",
    isDirectoryCollapsed ? "directory-collapsed" : "",
    isAnalyticsCollapsed ? "analytics-collapsed" : "",
    resizingPanel ? "is-resizing" : "",
    resizingPanel ? `is-resizing-${resizingPanel}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const workspaceStyle = {
    "--fleet-directory-width": `${directoryWidth}px`,
    "--fleet-analytics-width": `${analyticsWidth}px`,
  };

  const getPanelMaximumWidth = (panel) => {
    const workspaceWidth =
      workspaceRef.current?.getBoundingClientRect().width ||
      (typeof window !== "undefined" ? window.innerWidth : 1440);

    const isDirectory = panel === "directory";
    const minimum = isDirectory
      ? DIRECTORY_MIN_WIDTH
      : ANALYTICS_MIN_WIDTH;
    const hardMaximum = isDirectory
      ? fullscreen
        ? DIRECTORY_FULLSCREEN_MAX_WIDTH
        : DIRECTORY_NORMAL_MAX_WIDTH
      : fullscreen
        ? ANALYTICS_FULLSCREEN_MAX_WIDTH
        : ANALYTICS_NORMAL_MAX_WIDTH;
    const widthRatio = isDirectory ? 0.42 : 0.36;

    return Math.max(
      minimum,
      Math.min(hardMaximum, Math.floor(workspaceWidth * widthRatio)),
    );
  };

  const startPanelResize = (panel, event) => {
    if (event.button !== 0 || event.isPrimary === false) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    resizeAbortRef.current?.abort();

    const controller = new AbortController();
    const isDirectory = panel === "directory";
    const startX = event.clientX;
    const startWidth = isDirectory
      ? directoryWidth
      : analyticsWidth;
    const minimum = isDirectory
      ? DIRECTORY_MIN_WIDTH
      : ANALYTICS_MIN_WIDTH;
    const maximum = getPanelMaximumWidth(panel);
    const setWidth = isDirectory
      ? setDirectoryWidth
      : setAnalyticsWidth;

    resizeAbortRef.current = controller;
    setResizingPanel(panel);
    document.body.classList.add("fleet-panel-is-resizing");

    // Garde la poignée active même lorsque le pointeur traverse le canvas 3D.
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // La capture n'est pas indispensable : les événements sont aussi écoutés sur window.
    }

    const handlePointerMove = (moveEvent) => {
      moveEvent.preventDefault();
      moveEvent.stopPropagation();

      const pointerDifference = isDirectory
        ? moveEvent.clientX - startX
        : startX - moveEvent.clientX;

      setWidth(
        clamp(
          startWidth + pointerDifference,
          minimum,
          maximum,
        ),
      );
    };

    const stopResizing = () => {
      controller.abort();

      if (resizeAbortRef.current === controller) {
        resizeAbortRef.current = null;
      }

      setResizingPanel(null);
      document.body.classList.remove("fleet-panel-is-resizing");
    };

    document.addEventListener("pointermove", handlePointerMove, {
      signal: controller.signal,
      passive: false,
      capture: true,
    });
    document.addEventListener("pointerup", stopResizing, {
      signal: controller.signal,
      capture: true,
    });
    document.addEventListener("pointercancel", stopResizing, {
      signal: controller.signal,
      capture: true,
    });
    window.addEventListener("blur", stopResizing, {
      signal: controller.signal,
    });
  };

  const handleResizeKeyboard = (panel, event) => {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight"
    ) {
      return;
    }

    event.preventDefault();

    const separatorMovement =
      event.key === "ArrowRight" ? 12 : -12;

    if (panel === "directory") {
      setDirectoryWidth((current) =>
        clamp(
          current + separatorMovement,
          DIRECTORY_MIN_WIDTH,
          getPanelMaximumWidth("directory"),
        ),
      );

      return;
    }

    setAnalyticsWidth((current) =>
      clamp(
        current - separatorMovement,
        ANALYTICS_MIN_WIDTH,
        getPanelMaximumWidth("analytics"),
      ),
    );
  };

  return (
    <section
      ref={workspaceRef}
      className={workspaceClassName}
      style={workspaceStyle}
      aria-label="Supervision de la flotte opérationnelle"
    >
      {/* PANNEAU GAUCHE */}

      <aside
        className="fleet-workspace-panel fleet-directory"
        onClick={() => triggerObservationBadge()}
      >
        {isDirectoryCollapsed ? (
          <div className="fleet-panel-rail">
            <button
              type="button"
              className="fleet-rail-toggle"
              onClick={() =>
                setIsDirectoryCollapsed(false)
              }
              aria-label="Développer la liste des ruches"
              title="Développer la liste des ruches"
            >
              <ChevronRight size={18} />
            </button>

            <span className="fleet-heading-icon">
              <Users size={17} />
            </span>

            <b>{visibleTwins.length}</b>
            <small>Ruches</small>
          </div>
        ) : (
          <>
            <div className="fleet-panel-content">
              <header className="fleet-panel-heading">
                <span className="fleet-heading-icon">
                  <Users size={18} />
                </span>

                <div className="fleet-heading-title">
                  <small>RÉPERTOIRE</small>
                  <strong>Ruches projetées</strong>
                  <span>
                    Filtrer et sélectionner une ruche
                  </span>
                </div>

                <div className="fleet-panel-actions">
                  <button
                    type="button"
                    onClick={() =>
                      setDirectoryWidth(
                        DIRECTORY_DEFAULT_WIDTH,
                      )
                    }
                    aria-label="Réinitialiser la largeur"
                    title="Réinitialiser la largeur"
                  >
                    <RotateCcw size={15} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setIsDirectoryCollapsed(true)
                    }
                    aria-label="Réduire la liste des ruches"
                    title="Réduire le panneau"
                  >
                    <ChevronLeft size={17} />
                  </button>
                </div>
              </header>

              <div className="fleet-panel-scroll">
                {!hideBeekeeperFilter && <label
                  className="fleet-filter-label"
                  htmlFor="fleet-beekeeper-filter"
                >
                  <span>Sélectionner un rucher</span>

                  <select
                    id="fleet-beekeeper-filter"
                    value={beekeeper}
                    onChange={(event) =>
                      onBeekeeperChange(event.target.value)
                    }
                  >
                    <option value="all">
                      Tous les ruchers
                    </option>

                    {apiaryNames.map((name) => (
                      <option value={name} key={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>}

                <label
                  className="fleet-filter-label"
                  htmlFor="fleet-search-filter"
                >
                  <span>Rechercher une ruche</span>

                  <input
                    id="fleet-search-filter"
                    value={query}
                    onChange={(event) =>
                      onQueryChange?.(event.target.value)
                    }
                    placeholder="Nom, rucher ou état"
                  />
                </label>

                <div
                  className="fleet-severity-filter"
                  aria-label="Filtrer par état opérationnel"
                >
                  {[
                    "ALL",
                    "NORMAL",
                    "WARNING",
                    "CRITICAL",
                  ].map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={
                        severity === value ? "active" : ""
                      }
                      onClick={() =>
                        onSeverityChange?.(value)
                      }
                    >
                      {value === "ALL"
                        ? "Toutes"
                        : value === "WARNING"
                          ? "À surveiller"
                          : value}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="fleet-directory-summary fleet-directory-summary-trigger"
                  onClick={() => triggerObservationBadge()}
                  title="Afficher la dernière observation reçue pour Ruche 01"
                >
                  <div>
                    <b>{visibleTwins.length}</b>
                    <span>ruches visibles</span>
                  </div>

                  <small>
                    {attentionCount} sont à surveiller
                  </small>
                </button>

                <nav
                  className="fleet-hive-list"
                  aria-label="Ruches opérationnelles"
                >
                  {visibleTwins.map((twin) => (
                    <button
                      type="button"
                      key={twin.id || twin.hive_id}
                      onClick={() =>
                        onSelectHive(twin.hive_id)
                      }
                    >
                      <i
                        className={severityClass(
                          twin.global_severity,
                        )}
                      />

                      <span>
                        <b>{twin.hive_name}</b>
                        <small>{resolveApiary(twin)}</small>
                      </span>

                      <em
                        className={severityClass(
                          twin.global_severity,
                        )}
                      >
                        {twin.global_severity}
                      </em>
                    </button>
                  ))}
                </nav>
              </div>
            </div>
            <div
              className="fleet-resize-handle is-right"
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Redimensionner le panneau des ruches"
              aria-valuemin={DIRECTORY_MIN_WIDTH}
              aria-valuemax={getPanelMaximumWidth("directory")}
              aria-valuenow={directoryWidth}
              onPointerDown={(event) =>
                startPanelResize("directory", event)
              }
              onKeyDown={(event) =>
                handleResizeKeyboard("directory", event)
              }
              onDoubleClick={() =>
                setDirectoryWidth(DIRECTORY_DEFAULT_WIDTH)
              }
              onDragStart={(event) => event.preventDefault()}
            >
              <i />
            </div>
          </>
        )}
      </aside>

      {/* SCÈNE CENTRALE */}

      <section ref={stageRef} className="fleet-workspace-stage">
        <header className="fleet-stage-heading">
          <div>
            <span className="section-kicker">
              SUPERVISION 3D
            </span>

            <h2>
              {beekeeper === "all"
                ? "Supervision des ruchers"
                : beekeeper}
            </h2>

            <p>
              Sélectionnez un rucher, filtrez son état puis
              ouvrez une ruche pour analyser sa projection.
            </p>
          </div>

          <div className="fleet-stage-actions">
            <div className="fleet-stage-live">
              <Radio size={15} />
              <span>Observations fiables</span>
            </div>

            {onExpand && (
              <button
                type="button"
                className="fleet-expand-button"
                onClick={onExpand}
              >
                <Maximize2 size={17} />
                {fullscreen ? "Réduire" : "Agrandir"}
              </button>
            )}
          </div>
        </header>

        <OperationalFleetScene
          twins={visibleTwins}
          onSelect={onSelectHive}
          recentChangeByHive={recentChangeByHive}
          demoObservationByHive={demoObservationByHive}
          onAcknowledgeDemoObservation={acknowledgeDemoObservation}
          className={
            fullscreen ? "fleet-scene-expanded" : ""
          }
        />

        <footer
          className="fleet-state-legend"
          aria-label="Légende des états"
        >
          <span>
            <i className="normal" />
            Normal
          </span>

          <span>
            <i className="warning" />
            À surveiller
          </span>

          <span>
            <i className="critical" />
            Critique
          </span>

          <span className="fleet-open-detail">
            Cliquer sur une ruche pour ouvrir son détail
          </span>
        </footer>
      </section>

      {/* PANNEAU DROIT */}

      <aside className="fleet-workspace-panel fleet-analytics">
        {isAnalyticsCollapsed ? (
          <div className="fleet-panel-rail">
            <button
              type="button"
              className="fleet-rail-toggle"
              onClick={() =>
                setIsAnalyticsCollapsed(false)
              }
              aria-label="Développer les analytiques"
              title="Développer les analytiques"
            >
              <ChevronLeft size={18} />
            </button>

            <span className="fleet-heading-icon analytics">
              <Activity size={17} />
            </span>

            <b>{attentionCount}</b>
            <small>Alertes</small>
          </div>
        ) : (
          <>
            <div className="fleet-panel-content">
              <header className="fleet-panel-heading">
                <span className="fleet-heading-icon analytics">
                  <Activity size={18} />
                </span>

                <div className="fleet-heading-title">
                  <small>ANALYTIQUES</small>
                  <strong>État de la flotte</strong>
                  <span>Synthèse opérationnelle</span>
                </div>

                <div className="fleet-panel-actions">
                  <button
                    type="button"
                    onClick={() =>
                      setAnalyticsWidth(
                        ANALYTICS_DEFAULT_WIDTH,
                      )
                    }
                    aria-label="Réinitialiser la largeur"
                    title="Réinitialiser la largeur"
                  >
                    <RotateCcw size={15} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setIsAnalyticsCollapsed(true)
                    }
                    aria-label="Réduire les analytiques"
                    title="Réduire le panneau"
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              </header>

              <div className="fleet-panel-scroll">
                <div className="fleet-severity-summary">
                  <article className="normal">
                    <b>{severityCounts.normal}</b>
                    <span>Normales</span>
                  </article>

                  <article className="warning">
                    <b>{severityCounts.warning}</b>
                    <span>À surveiller</span>
                  </article>

                  <article className="critical">
                    <b>{severityCounts.critical}</b>
                    <span>Critiques</span>
                  </article>
                </div>

                <section className="fleet-state-changes" aria-label="Changements d'état récents">
                  <header>
                    <div>
                      <span className="fleet-state-changes-icon">
                        <Clock3 size={15} />
                      </span>
                      <div>
                        <small>CHANGEMENTS D'ÉTAT</small>
                        <b>Évolutions récentes</b>
                      </div>
                    </div>
                    <em>{displayedStateChanges.length} récent{displayedStateChanges.length > 1 ? "s" : ""}</em>
                  </header>

                  {displayedStateChanges.length ? (
                    <div className="fleet-state-change-list">
                      {displayedStateChanges.map((change) => {
                        const isRecent = Boolean(recentChangeByHive[String(change.hive_id)]?.id === change.id);
                        const isObservation = Array.isArray(change.reason_codes)
                          && change.reason_codes.includes("OBSERVATION_RECUE");
                        return (
                          <button
                            type="button"
                            key={`${change.hive_id}-${change.id}`}
                            className={isRecent ? "is-recent" : ""}
                            onClick={() => onSelectHive(change.hive_id)}
                          >
                            <span className={`fleet-state-change-dot ${severityClass(change.new_value || change.severity)}`} />
                            <span className="fleet-state-change-copy">
                              <b>{change.hive_name}</b>
                              <strong>
                                {isObservation
                                  ? `Observation reçue · ${stateLabel(change.new_value || change.severity)}`
                                  : `${stateLabel(change.previous_value)} → ${stateLabel(change.new_value || change.severity)}`}
                              </strong>
                              <small>{reasonLabel(change.reason_codes)}</small>
                            </span>
                            <span className="fleet-state-change-time">
                              <time>{displayTime(change.projected_at || change.observed_at)}</time>
                              <ArrowRight size={13} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="fleet-state-change-empty">
                      <span />
                      <p>Aucun changement d'état n'est disponible dans l'historique chargé.</p>
                    </div>
                  )}

                  <footer>
                    Badge 3D actif pendant {RECENT_CHANGE_WINDOW_MINUTES} min après une observation reçue.
                  </footer>
                </section>

                <dl className="fleet-analytics-facts">
                  <div>
                    <dt>À surveiller</dt>
                    <dd>
                      {attentionCount} ruche
                      {attentionCount > 1 ? "s" : ""}
                    </dd>
                  </div>

                  <div>
                    <dt>Dernière projection</dt>
                    <dd>{displayTime(displayedLatestProjection)}</dd>
                  </div>

                </dl>
              </div>
            </div>

            <div
              className="fleet-resize-handle is-left"
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Redimensionner le panneau analytique"
              aria-valuemin={ANALYTICS_MIN_WIDTH}
              aria-valuemax={getPanelMaximumWidth("analytics")}
              aria-valuenow={analyticsWidth}
              onPointerDown={(event) =>
                startPanelResize("analytics", event)
              }
              onKeyDown={(event) =>
                handleResizeKeyboard("analytics", event)
              }
              onDoubleClick={() =>
                setAnalyticsWidth(
                  ANALYTICS_DEFAULT_WIDTH,
                )
              }
              onDragStart={(event) => event.preventDefault()}
            >
              <i />
            </div>
          </>
        )}
      </aside>

      {resizingPanel && (
        <div
          className="fleet-resize-shield"
          aria-hidden="true"
        />
      )}
    </section>
  );
}
