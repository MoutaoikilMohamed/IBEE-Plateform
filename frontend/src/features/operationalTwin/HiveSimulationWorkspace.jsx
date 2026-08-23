import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock3,
  Download,
  FileText,
  FlaskConical,
  History,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SimulationLauncherCard } from "../simulation";
import { downloadSimulationPdf } from "../simulation/simulationReportPdf";
import "./hiveSimulationWorkspace.css";

const HISTORY_STORAGE_KEY = "ibee.simulation.history";

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(value);
  }
}

function severityTone(value) {
  const normalized = String(value || "NORMAL").toUpperCase();
  if (normalized === "CRITICAL") return "critical";
  if (["WARNING", "DEGRADED", "A_SURVEILLER", "A SURVEILLER"].includes(normalized)) {
    return "warning";
  }
  return "normal";
}

function readHiveHistory(twin) {
  if (typeof window === "undefined") return [];
  const parsed = safeJsonParse(window.localStorage.getItem(HISTORY_STORAGE_KEY), []);
  const entries = Array.isArray(parsed) ? parsed.filter(Boolean) : [];

  return entries.filter((entry) => {
    if (entry?.hiveId && twin?.hive_id) {
      return String(entry.hiveId) === String(twin.hive_id);
    }
    return String(entry?.hiveName || "") === String(twin?.hive_name || "");
  });
}

function downloadEntryReport(entry) {
  if (!entry) return;

  downloadSimulationPdf({
    result: entry.result,
    payload: entry.payload,
    scenario: { id: entry.scenarioName, name: entry.scenarioName },
    state: {
      target: {
        hiveId: entry.hiveId || entry.hiveName,
        deviceId: entry.deviceId || undefined,
      },
      domain: entry.domain,
      mode: entry.mode,
    },
    hiveName: entry.hiveName,
  });
}

export default function HiveSimulationWorkspace({ twin, onBack, onSimulationComplete }) {
  const [wizardSession, setWizardSession] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const refreshHistory = useCallback(() => {
    setRefreshTick((current) => current + 1);
  }, []);

  useEffect(() => {
    const onFocus = () => refreshHistory();
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onFocus);

    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onFocus);
    };
  }, [refreshHistory]);

  const history = useMemo(() => readHiveHistory(twin), [twin, refreshTick]);
  const latestEntry = history[0] || null;

  return (
    <div className="hive-simulation-workspace">
      <header className="hive-simulation-header">
        <button type="button" className="hive-simulation-back" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Retour aux outils</span>
        </button>

        <div className="hive-simulation-heading">
          <span className="section-kicker">SIMULATION CONTEXTUALISÉE</span>
          <h2>{twin.hive_name}</h2>
          <p>
            Historique des simulations biologiques liées à cette ruche, avec
            ouverture du laboratoire isolé dans le même contexte visuel.
          </p>
        </div>
      </header>

      <section className="hive-simulation-hero">
        <article className="hive-simulation-hero-card">
          <span className="hive-simulation-hero-icon">
            <Sparkles size={18} />
          </span>
          <div>
            <b>Simulation liée à la ruche en cours</b>
            <p>
              La fenêtre de laboratoire s'ouvre au-dessus du Twin courant avec
              un fond flouté, sans quitter la supervision 3D.
            </p>
          </div>
        </article>

        <article className="hive-simulation-hero-card muted">
          <span className="hive-simulation-hero-icon success">
            <ShieldCheck size={18} />
          </span>
          <div>
            <b>Projection protégée</b>
            <p>
              Le Twin opérationnel n'est pas modifié. La simulation reste un
              laboratoire isolé et audité.
            </p>
          </div>
        </article>
      </section>

      <section className="hive-simulation-actions-grid">
        <button
          type="button"
          className="hive-simulation-primary"
          onClick={() => setWizardSession((current) => current + 1)}
        >
          <FlaskConical size={17} />
          <span>Simuler un comportement</span>
        </button>

        <button
          type="button"
          className="hive-simulation-secondary"
          disabled={!latestEntry}
          onClick={() => downloadEntryReport(latestEntry)}
        >
          <FileText size={16} />
          <span>Rapport simulation</span>
        </button>

        <button
          type="button"
          className="hive-simulation-secondary"
          onClick={refreshHistory}
        >
          <RefreshCw size={16} />
          <span>Actualiser</span>
        </button>
      </section>

      <section className="hive-simulation-summary-row">
        <article>
          <small>Simulations de la ruche</small>
          <b>{history.length}</b>
        </article>
        <article>
          <small>Dernière sévérité</small>
          <b>{latestEntry?.severity || "Aucune"}</b>
        </article>
        <article>
          <small>Dernière exécution</small>
          <b>{latestEntry ? formatDateTime(latestEntry.createdAt) : "—"}</b>
        </article>
      </section>

      <section className="hive-simulation-history-panel">
        <div className="hive-simulation-history-head">
          <div>
            <span className="section-kicker">HISTORIQUE LOCAL</span>
            <h3>Simulations déjà réalisées sur cette ruche</h3>
          </div>
          <span className="hive-simulation-history-count">{history.length}</span>
        </div>

        {history.length ? (
          <div className="hive-simulation-history-list">
            {history.map((entry) => (
              <article
                key={entry.id}
                className={`hive-simulation-history-item ${severityTone(entry.severity)}`}
              >
                <div className="hive-simulation-history-top">
                  <strong>{entry.scenarioName || "Configuration manuelle"}</strong>
                  <span>{entry.severity || "NORMAL"}</span>
                </div>

                <p>
                  {entry.reasons?.length
                    ? entry.reasons.join(" · ")
                    : "Aucun écart prioritaire signalé."}
                </p>

                <div className="hive-simulation-history-meta">
                  <span>
                    <Clock3 size={13} />
                    {formatDateTime(entry.createdAt)}
                  </span>
                  <span>
                    <History size={13} />
                    {entry.mode === "MANUAL" ? "Mode manuel" : "Scénario guidé"}
                  </span>
                </div>

                <div className="hive-simulation-history-actions">
                  <button type="button" onClick={() => downloadEntryReport(entry)}>
                    <Download size={14} /> PDF
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hive-simulation-empty">
            <History size={18} />
            <p>Aucune simulation n'a encore été enregistrée pour cette ruche.</p>
          </div>
        )}
      </section>

      {wizardSession > 0 ? (
        <SimulationLauncherCard
          key={`hive-simulation-${wizardSession}`}
          twins={[twin]}
          hideLauncher
          openOnMount
          initialTwin={twin}
          onHistoryChange={refreshHistory}
          onSimulationComplete={onSimulationComplete}
          onClosed={() => {
            setWizardSession(0);
            refreshHistory();
          }}
        />
      ) : null}
    </div>
  );
}
