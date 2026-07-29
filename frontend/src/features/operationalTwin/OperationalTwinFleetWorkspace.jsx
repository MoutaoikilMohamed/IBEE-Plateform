import { useMemo, useState } from "react";
import { Activity, ChevronLeft, ChevronRight, Maximize2, Radio, Users } from "lucide-react";
import OperationalFleetScene from "../twin3d/OperationalFleetScene";
import "./operationalTwinFleetWorkspace.css";

const ATTENTION_STATES = new Set(["DEGRADED", "WARNING", "CRITICAL"]);

function severityClass(value) {
  const state = String(value || "").toUpperCase();
  if (state === "CRITICAL") return "critical";
  if (state === "WARNING" || state === "DEGRADED") return "warning";
  return "normal";
}

function displayTime(value) {
  if (!value) return "--:--";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "--:--";
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export default function OperationalTwinFleetWorkspace({
  twins = [],
  beekeeper,
  severity = "ALL",
  query = "",
  beekeeperOf,
  onBeekeeperChange,
  onSeverityChange,
  onQueryChange,
  onSelectHive,
  onExpand,
  fullscreen = false,
}) {
  const [isDirectoryCollapsed, setIsDirectoryCollapsed] = useState(false);
  const [isAnalyticsCollapsed, setIsAnalyticsCollapsed] = useState(false);
  const beekeeperNames = useMemo(
    () => [...new Set(twins.map(beekeeperOf))].sort((first, second) => first.localeCompare(second, "fr")),
    [twins, beekeeperOf],
  );
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const visibleTwins = twins
    .filter((twin) => beekeeper === "all" || beekeeperOf(twin) === beekeeper)
    .filter((twin) => severity === "ALL" || String(twin.global_severity || "").toUpperCase() === severity)
    .filter((twin) => !normalizedQuery || [twin.hive_name, beekeeperOf(twin), twin.global_severity].filter(Boolean).join(" ").toLocaleLowerCase("fr").includes(normalizedQuery));
  const signals = visibleTwins.flatMap((twin) => twin.signals || []);
  const reliableSignals = signals.filter((signal) => signal.acquisition_status === "OK").length;
  const severityCounts = visibleTwins.reduce((counts, twin) => {
    counts[severityClass(twin.global_severity)] += 1;
    return counts;
  }, { normal: 0, warning: 0, critical: 0 });
  const attentionCount = visibleTwins.filter((twin) => ATTENTION_STATES.has(String(twin.global_severity || "").toUpperCase())).length;
  const latestProjection = visibleTwins
    .map((twin) => twin.last_projected_at)
    .filter(Boolean)
    .sort()
    .at(-1);
  const workspaceClassName = [
    "operational-twin-workspace",
    fullscreen ? "is-fullscreen" : "",
    isDirectoryCollapsed ? "directory-collapsed" : "",
    isAnalyticsCollapsed ? "analytics-collapsed" : "",
  ].filter(Boolean).join(" ");

  return <section className={workspaceClassName} aria-label="Supervision de la flotte opérationnelle">
    <aside className="fleet-workspace-panel fleet-directory">
      <button
        type="button"
        className="fleet-panel-toggle"
        onClick={() => setIsDirectoryCollapsed((current) => !current)}
        aria-label={isDirectoryCollapsed ? "Développer la liste des ruches" : "Réduire la liste des ruches"}
        title={isDirectoryCollapsed ? "Développer la liste des ruches" : "Réduire la liste des ruches"}
      >
        {isDirectoryCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
      </button>
      {!isDirectoryCollapsed && <div className="fleet-panel-content">
        <header className="fleet-panel-heading">
          <span className="fleet-heading-icon"><Users size={17} /></span>
          <div><small>APICULTEUR</small><strong>Ruches projetées</strong></div>
        </header>
        <label className="fleet-filter-label" htmlFor="fleet-beekeeper-filter">Sélectionner un apiculteur
          <select id="fleet-beekeeper-filter" value={beekeeper} onChange={(event) => onBeekeeperChange(event.target.value)}>
            <option value="all">Tous les apiculteurs</option>
            {beekeeperNames.map((name) => <option value={name} key={name}>{name}</option>)}
          </select>
        </label>
        <label className="fleet-filter-label" htmlFor="fleet-search-filter">Rechercher une ruche
          <input id="fleet-search-filter" value={query} onChange={(event) => onQueryChange?.(event.target.value)} placeholder="Nom ou état" />
        </label>
        <div className="fleet-severity-filter" aria-label="Filtrer par état opérationnel">
          {["ALL", "NORMAL", "WARNING", "CRITICAL"].map((value) => <button type="button" key={value} className={severity === value ? "active" : ""} onClick={() => onSeverityChange?.(value)}>{value === "ALL" ? "Toutes" : value === "WARNING" ? "À suivre" : value}</button>)}
        </div>
        <div className="fleet-directory-summary"><b>{visibleTwins.length}</b><span>ruches visibles</span></div>
        <nav className="fleet-hive-list" aria-label="Ruches opérationnelles">
          {visibleTwins.map((twin) => <button type="button" key={twin.id || twin.hive_id} onClick={() => onSelectHive(twin.hive_id)}>
            <i className={severityClass(twin.global_severity)} />
            <span><b>{twin.hive_name}</b><small>{beekeeperOf(twin)}</small></span>
            <em className={severityClass(twin.global_severity)}>{twin.global_severity}</em>
          </button>)}
        </nav>
      </div>}
    </aside>

    <section className="fleet-workspace-stage">
      <header className="fleet-stage-heading">
        <div>
          <span className="section-kicker">SUPERVISION 3D</span>
          <h2>{beekeeper === "all" ? "Flotte opérationnelle" : beekeeper}</h2>
          <p>Les anneaux indiquent l’état courant; sélectionnez une ruche pour analyser sa projection.</p>
        </div>
        <div className="fleet-stage-live"><Radio size={15} /><span>Observations fiables</span></div>
        {onExpand && <button type="button" className="fleet-expand-button" onClick={onExpand}><Maximize2 size={17} /> Agrandir</button>}
      </header>
      <OperationalFleetScene twins={visibleTwins} onSelect={onSelectHive} className={fullscreen ? "fleet-scene-expanded" : ""} />
      <footer className="fleet-state-legend" aria-label="Légende des états">
        <span><i className="normal" />Normal</span>
        <span><i className="warning" />À suivre</span>
        <span><i className="critical" />Critique</span>
        <span className="fleet-open-detail">Cliquer une ruche pour le drill-down</span>
      </footer>
    </section>

    <aside className="fleet-workspace-panel fleet-analytics">
      <button
        type="button"
        className="fleet-panel-toggle"
        onClick={() => setIsAnalyticsCollapsed((current) => !current)}
        aria-label={isAnalyticsCollapsed ? "Développer les analytics" : "Réduire les analytics"}
        title={isAnalyticsCollapsed ? "Développer les analytics" : "Réduire les analytics"}
      >
        {isAnalyticsCollapsed ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
      </button>
      {!isAnalyticsCollapsed && <div className="fleet-panel-content">
        <header className="fleet-panel-heading">
          <span className="fleet-heading-icon analytics"><Activity size={17} /></span>
          <div><small>ANALYTIQUES</small><strong>État de la flotte</strong></div>
        </header>
        <div className="fleet-severity-summary">
          <article className="normal"><b>{severityCounts.normal}</b><span>Normales</span></article>
          <article className="warning"><b>{severityCounts.warning}</b><span>À suivre</span></article>
          <article className="critical"><b>{severityCounts.critical}</b><span>Critiques</span></article>
        </div>
        <section className="fleet-health-meter">
          <header><span>Signaux exploitables</span><b>{signals.length ? Math.round((reliableSignals / signals.length) * 100) : 0}%</b></header>
          <div><i style={{ width: `${signals.length ? (reliableSignals / signals.length) * 100 : 0}%` }} /></div>
          <small>{reliableSignals} / {signals.length} acquisitions conformes</small>
        </section>
        <dl className="fleet-analytics-facts">
          <div><dt>Attention requise</dt><dd>{attentionCount} ruche{attentionCount > 1 ? "s" : ""}</dd></div>
          <div><dt>Dernière projection</dt><dd>{displayTime(latestProjection)}</dd></div>
          <div><dt>Politique active</dt><dd>Operational v2</dd></div>
        </dl>
      </div>}
    </aside>
  </section>;
}
