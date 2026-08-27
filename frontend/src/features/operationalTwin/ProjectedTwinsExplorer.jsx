import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  LayoutGrid,
  List as ListIcon,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import "./projectedTwinsExplorer.css";

const STATUS_PRIORITY = {
  critical: 0,
  warning: 1,
  normal: 2,
};

const SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Ruche à son emplacement",
  LID_CLOSED: "Couvercle fermé",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Alimentation de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
  POWER_VOLTAGE: "Tension d’alimentation",
  COMMUNICATION_AVAILABILITY: "Disponibilité de communication",
};

const SIGNAL_ISSUE_LABELS = {
  HIVE_AT_REFERENCE: "Ruche hors de son emplacement",
  LID_CLOSED: "Couvercle ouvert",
  MAIN_POWER_PRESENT: "Alimentation principale absente",
  BACKUP_POWER_AVAILABLE: "Alimentation de secours indisponible",
  INSIDE_GEOFENCE: "Ruche hors de la zone autorisée",
  POWER_VOLTAGE: "Tension d’alimentation faible",
  COMMUNICATION_AVAILABILITY: "Communication indisponible",
};

function normalize(value) {
  return String(value || "").trim().toUpperCase();
}

function statusOf(value) {
  const state = normalize(value);

  if (["CRITICAL", "FAULT", "DISCONNECTED"].includes(state)) {
    return {
      key: "critical",
      label: "Critique",
    };
  }

  if (["WARNING", "DEGRADED", "READY"].includes(state)) {
    return {
      key: "warning",
      label: "À suivre",
    };
  }

  return {
    key: "normal",
    label: "Normal",
  };
}

function signalIssue(signal) {
  const acquisitionStatus = normalize(signal?.acquisition_status || "OK");
  const severity = statusOf(signal?.local_severity);
  const signalType = signal?.signal_type;
  const baseLabel = SIGNAL_LABELS[signalType] || signalType || "Signal opérationnel";

  if (acquisitionStatus !== "OK") {
    return {
      key: signalType || signal?.id,
      label: `${baseLabel} indisponible`,
      tone: "critical",
    };
  }

  if (severity.key === "normal") {
    return null;
  }

  return {
    key: signalType || signal?.id,
    label: SIGNAL_ISSUE_LABELS[signalType] || baseLabel,
    tone: severity.key,
  };
}

function issuesOf(twin) {
  return (twin?.signals || []).map(signalIssue).filter(Boolean);
}

function formatProjection(value) {
  if (!value) {
    return "Non projetée";
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "Non projetée";
  }

  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(parsed);
}

function timestamp(value) {
  const parsed = new Date(value || 0);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function countLabel(count) {
  return `${count} ruche${count > 1 ? "s" : ""}`;
}

function TwinStatusBadge({ status }) {
  return (
    <span className={`projected-twin-status is-${status.key}`}>
      <i />
      {status.label}
    </span>
  );
}

function TwinIssueSummary({ issues }) {
  if (!issues.length) {
    return (
      <div className="projected-twin-health is-normal">
        <CheckCircle2 size={17} />
        <span>
          <b>Tous les signaux sont conformes</b>
          <small>Aucun écart opérationnel détecté</small>
        </span>
      </div>
    );
  }

  const visibleIssues = issues.slice(0, 2);
  const hiddenCount = Math.max(0, issues.length - visibleIssues.length);

  return (
    <div className="projected-twin-health is-attention">
      <div className="projected-twin-health-title">
        <AlertTriangle size={16} />
        <span>
          {issues.length} signal{issues.length > 1 ? "s" : ""} nécessite
          {issues.length > 1 ? "nt" : ""} une attention
        </span>
      </div>

      <div className="projected-twin-issues">
        {visibleIssues.map((issue) => (
          <span className={`is-${issue.tone}`} key={issue.key}>
            {issue.label}
          </span>
        ))}

        {hiddenCount > 0 && (
          <span className="is-more">+{hiddenCount}</span>
        )}
      </div>
    </div>
  );
}

function TwinCard({ twin, beekeeperName, onOpen }) {
  const status = statusOf(twin.global_severity);
  const issues = issuesOf(twin);

  return (
    <button
      type="button"
      className={`projected-twin-card is-${status.key}`}
      onClick={() => onOpen(twin.hive_id)}
      aria-label={`Ouvrir la fiche de ${twin.hive_name}`}
    >
      <span className="projected-twin-card-accent" aria-hidden="true" />

      <header>
        <span className="projected-twin-card-icon">
          <Box size={23} />
        </span>

        <span className="projected-twin-card-identity">
          <small>RUCHE PROJETÉE</small>
          <strong>{twin.hive_name}</strong>
        </span>

        <TwinStatusBadge status={status} />
      </header>

      <div className="projected-twin-card-meta">
        <span>
          <UserRound size={14} />
          {beekeeperName}
        </span>
        <span>
          <Clock3 size={14} />
          {formatProjection(twin.last_projected_at)}
        </span>
      </div>

      <TwinIssueSummary issues={issues} />

      <footer>
        <span>
          Révision <b>{twin.revision ?? "—"}</b>
        </span>
        <span className="projected-twin-open-action">
          Voir la fiche
          <ChevronRight size={16} />
        </span>
      </footer>
    </button>
  );
}

function TwinList({ twins, beekeeperOf, onOpen }) {
  return (
    <div className="projected-twin-list">
      <div className="projected-twin-list-head" aria-hidden="true">
        <span>Ruche</span>
        <span>État</span>
        <span>Situation opérationnelle</span>
        <span>Projection</span>
        <span>Révision</span>
        <span />
      </div>

      <div className="projected-twin-list-body">
        {twins.map((twin) => {
          const status = statusOf(twin.global_severity);
          const issues = issuesOf(twin);

          return (
            <button
              type="button"
              className={`projected-twin-list-row is-${status.key}`}
              key={twin.id || twin.hive_id}
              onClick={() => onOpen(twin.hive_id)}
            >
              <span className="projected-twin-list-identity">
                <i className="projected-twin-list-icon">
                  <Box size={19} />
                </i>
                <span>
                  <b>{twin.hive_name}</b>
                  <small>{beekeeperOf(twin)}</small>
                </span>
              </span>

              <TwinStatusBadge status={status} />

              <span className="projected-twin-list-situation">
                {issues.length ? (
                  <>
                    <AlertTriangle size={15} />
                    <span>
                      <b>{issues[0].label}</b>
                      <small>
                        {issues.length} signal{issues.length > 1 ? "s" : ""} en écart
                      </small>
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>
                      <b>Signaux conformes</b>
                      <small>Aucune attention requise</small>
                    </span>
                  </>
                )}
              </span>

              <time>{formatProjection(twin.last_projected_at)}</time>
              <span className="projected-twin-list-revision">v{twin.revision ?? "—"}</span>
              <ChevronRight className="projected-twin-list-arrow" size={18} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function ProjectedTwinsExplorer({
  twins = [],
  totalCount = twins.length,
  beekeeper = "all",
  severity = "ALL",
  query = "",
  beekeeperOf,
  onQueryChange,
  onSeverityChange,
  onClearBeekeeper,
  onSelectHive,
  operational = false,
}) {
  const [view, setView] = useState("cards");
  const [sort, setSort] = useState("attention");
  const [collapsed, setCollapsed] = useState(false);

  const sortedTwins = useMemo(() => {
    const result = [...twins];

    if (sort === "name") {
      return result.sort((first, second) =>
        String(first.hive_name || "").localeCompare(
          String(second.hive_name || ""),
          "fr",
        ),
      );
    }

    if (sort === "recent") {
      return result.sort(
        (first, second) =>
          timestamp(second.last_projected_at) - timestamp(first.last_projected_at),
      );
    }

    return result.sort((first, second) => {
      const statusDifference =
        STATUS_PRIORITY[statusOf(first.global_severity).key] -
        STATUS_PRIORITY[statusOf(second.global_severity).key];

      if (statusDifference !== 0) {
        return statusDifference;
      }

      return String(first.hive_name || "").localeCompare(
        String(second.hive_name || ""),
        "fr",
      );
    });
  }, [twins, sort]);

  const counts = useMemo(
    () =>
      twins.reduce(
        (result, twin) => {
          result[statusOf(twin.global_severity).key] += 1;
          return result;
        },
        { normal: 0, warning: 0, critical: 0 },
      ),
    [twins],
  );

  const hasActiveFilters =
    Boolean(query.trim()) || severity !== "ALL" || beekeeper !== "all";

  const clearFilters = () => {
    onQueryChange?.("");
    onSeverityChange?.("ALL");
    onClearBeekeeper?.();
  };

  return (
    <section
      className={`projected-twins-explorer ${collapsed ? "is-collapsed" : ""}`}
      aria-label="Ruches projetées"
    >
      <header className="projected-twins-heading">
        <div className="projected-twins-heading-main">
          <span className="projected-twins-heading-icon">
            <Box size={22} />
          </span>

          <div>
            <span className="projected-twins-kicker">INVENTAIRE OPÉRATIONNEL</span>
            <h2>Ruches projetées</h2>
            <p>{operational ? "1 rucher · 9 ruches supervisées avec leurs signaux opérationnels." : "Supervision des ruches et de leurs signaux opérationnels."}</p>
          </div>
        </div>

        <div className="projected-twins-heading-actions">
          <div className="projected-twins-summary" aria-label="Synthèse des états">
            <span className="is-normal"><i />{counts.normal}</span>
            <span className="is-warning"><i />{counts.warning}</span>
            <span className="is-critical"><i />{counts.critical}</span>
          </div>

          <span className="projected-twins-count">
            <b>{twins.length}</b>
            <small>sur {totalCount}</small>
          </span>

          <button
            type="button"
            className="projected-twins-collapse"
            onClick={() => setCollapsed((current) => !current)}
            aria-expanded={!collapsed}
            title={collapsed ? "Afficher les ruches projetées" : "Réduire la section"}
          >
            {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>
      </header>

      {!collapsed && (
        <>
          <div className="projected-twins-toolbar">
            <label className="projected-twins-search">
              <Search size={17} />
              <input
                type="search"
                value={query}
                onChange={(event) => onQueryChange?.(event.target.value)}
                placeholder="Rechercher une ruche, un apiculteur ou un état…"
                aria-label="Rechercher une ruche projetée"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange?.("")}
                  aria-label="Effacer la recherche"
                >
                  <X size={15} />
                </button>
              )}
            </label>

            <label className="projected-twins-select">
              <SlidersHorizontal size={16} />
              <select
                value={severity}
                onChange={(event) => onSeverityChange?.(event.target.value)}
                aria-label="Filtrer les ruches par état"
              >
                <option value="ALL">Tous les états</option>
                <option value="NORMAL">Normales</option>
                <option value="WARNING">À suivre</option>
                <option value="CRITICAL">Critiques</option>
              </select>
              <ChevronDown size={14} />
            </label>

            <label className="projected-twins-select">
              <ArrowUpDown size={16} />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                aria-label="Trier les ruches projetées"
              >
                <option value="attention">Priorité opérationnelle</option>
                <option value="name">Nom de la ruche</option>
                <option value="recent">Projection la plus récente</option>
              </select>
              <ChevronDown size={14} />
            </label>

            <div className="projected-twins-view-switch" aria-label="Mode d’affichage">
              <button
                type="button"
                className={view === "cards" ? "active" : ""}
                onClick={() => setView("cards")}
                aria-pressed={view === "cards"}
                title="Vue cartes"
              >
                <LayoutGrid size={17} />
                <span>Cartes</span>
              </button>

              <button
                type="button"
                className={view === "list" ? "active" : ""}
                onClick={() => setView("list")}
                aria-pressed={view === "list"}
                title="Vue liste"
              >
                <ListIcon size={17} />
                <span>Liste</span>
              </button>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="projected-twins-active-filters">
              <span>Filtres synchronisés avec la scène 3D</span>

              <div>
                {beekeeper !== "all" && (
                  <button type="button" onClick={onClearBeekeeper}>
                    Apiculteur : {beekeeper}
                    <X size={13} />
                  </button>
                )}

                {severity !== "ALL" && (
                  <button type="button" onClick={() => onSeverityChange?.("ALL")}>
                    État : {statusOf(severity).label}
                    <X size={13} />
                  </button>
                )}

                {query.trim() && (
                  <button type="button" onClick={() => onQueryChange?.("")}>
                    Recherche : {query}
                    <X size={13} />
                  </button>
                )}

                <button type="button" className="clear-all" onClick={clearFilters}>
                  Tout effacer
                </button>
              </div>
            </div>
          )}

          {sortedTwins.length ? (
            view === "cards" ? (
              <div className="projected-twins-card-grid">
                {sortedTwins.map((twin) => (
                  <TwinCard
                    key={twin.id || twin.hive_id}
                    twin={twin}
                    beekeeperName={beekeeperOf(twin)}
                    onOpen={onSelectHive}
                  />
                ))}
              </div>
            ) : (
              <TwinList
                twins={sortedTwins}
                beekeeperOf={beekeeperOf}
                onOpen={onSelectHive}
              />
            )
          ) : (
            <div className="projected-twins-empty">
              <span><Search size={22} /></span>
              <h3>Aucune ruche correspondante</h3>
              <p>Modifiez la recherche ou les filtres synchronisés avec la scène.</p>
              <button type="button" onClick={clearFilters}>Réinitialiser les filtres</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
