import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  CheckCircle2,
  Database,
  Gauge,
  ListChecks,
  LoaderCircle,
  MonitorCog,
  X,
  XCircle,
} from "lucide-react";
import http from "../../api/client";
import "./threeDReadinessGate.css";

export const THREE_D_PREFERENCE_KEY = "ibee.preference.3d-enabled";

const MODEL_URL = "/models/ibee_connected_hive.glb";
const MIN_DISPLAY_MS = 2000;
const operational = false;

function isThreeDPreferenceEnabled() {
  try {
    return localStorage.getItem(THREE_D_PREFERENCE_KEY) !== "false";
  } catch {
    return true;
  }
}

function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      (window.WebGL2RenderingContext && canvas.getContext("webgl2")) ||
      (window.WebGLRenderingContext &&
        (canvas.getContext("webgl") ||
          canvas.getContext("experimental-webgl")))
    );
  } catch {
    return false;
  }
}

async function modelIsReachable() {
  try {
    const head = await fetch(MODEL_URL, {
      method: "HEAD",
      cache: "no-cache",
    });
    if (head.ok) return true;
  } catch {
    // fallback vers GET
  }

  try {
    const response = await fetch(MODEL_URL, {
      method: "GET",
      headers: { Range: "bytes=0-0" },
      cache: "force-cache",
    });
    return response.ok || response.status === 206;
  } catch {
    return false;
  }
}

async function apiIsHealthy() {
  try {
    const response = await http.get("/health", { timeout: 4500 });
    return Boolean(response?.data?.ok);
  } catch {
    return false;
  }
}

const INITIAL_CHECKS = [
  {
    id: "preference",
    label: "Préférence d’affichage",
    description: "La vue 3D doit être autorisée sur ce poste.",
    Icon: MonitorCog,
    state: "waiting",
  },
  {
    id: "webgl",
    label: "Moteur graphique",
    description: "Vérification du support WebGL du navigateur.",
    Icon: Gauge,
    state: "waiting",
  },
  {
    id: "model",
    label: "Ressource 3D",
    description: "Disponibilité du modèle de ruche utilisé par la scène.",
    Icon: Box,
    state: "waiting",
  },
  {
    id: "api",
    label: "Service I-BEE",
    description: "Vérification légère de la disponibilité du backend.",
    Icon: Database,
    state: "waiting",
  },
];

function statusIcon(state) {
  if (state === "ok") return <CheckCircle2 size={17} />;
  if (state === "error" || state === "disabled") return <XCircle size={17} />;
  return <LoaderCircle className="three-d-gate-spin" size={17} />;
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export default function ThreeDReadinessGate({ open, onClose, onResolved }) {
  const [checks, setChecks] = useState(INITIAL_CHECKS);
  const [phase, setPhase] = useState("idle");
  const [elapsedMs, setElapsedMs] = useState(0);

  const resolvedRef = useRef(false);
  const timerRef = useRef(null);
  const intervalRef = useRef(null);

  const failed = useMemo(
    () => checks.some((item) => ["error", "disabled"].includes(item.state)),
    [checks]
  );

  const progressPercent = Math.min(
    100,
    Math.round((elapsedMs / MIN_DISPLAY_MS) * 100)
  );
  const secondsLeft = Math.max(
    0,
    Math.ceil((MIN_DISPLAY_MS - elapsedMs) / 1000)
  );

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;
    const startedAt = Date.now();

    resolvedRef.current = false;
    setElapsedMs(0);
    setChecks(INITIAL_CHECKS.map((item) => ({ ...item, state: "waiting" })));
    setPhase("checking");

    intervalRef.current = window.setInterval(() => {
      const delta = Date.now() - startedAt;
      setElapsedMs(Math.min(delta, MIN_DISPLAY_MS));
    }, 80);

    const updateCheck = (id, state) => {
      if (cancelled) return;
      setChecks((current) =>
        current.map((item) => (item.id === id ? { ...item, state } : item))
      );
    };

    const finish = async (mode, nextPhase) => {
      if (cancelled || resolvedRef.current) return;
      resolvedRef.current = true;

      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, MIN_DISPLAY_MS - elapsed);

      if (remaining > 0) {
        await wait(remaining);
      }

      if (cancelled) return;

      setElapsedMs(MIN_DISPLAY_MS);
      setPhase(nextPhase);

      timerRef.current = window.setTimeout(() => {
        if (!cancelled) onResolved?.({ mode });
        }, 250);
    };

    if (operational) {
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        setElapsedMs(MIN_DISPLAY_MS);
        setPhase("ready");
        onResolved?.({ mode: "3d" });
      }, MIN_DISPLAY_MS);
      return () => {
        cancelled = true;
        if (timerRef.current) window.clearTimeout(timerRef.current);
        if (intervalRef.current) window.clearInterval(intervalRef.current);
      };
    }

    const run = async () => {
      const preferenceEnabled = isThreeDPreferenceEnabled();
      updateCheck("preference", preferenceEnabled ? "ok" : "disabled");

      if (!preferenceEnabled) {
        updateCheck("webgl", "disabled");
        updateCheck("model", "disabled");

        const apiHealthy = await apiIsHealthy();
        updateCheck("api", apiHealthy ? "ok" : "error");

        await finish("list", "fallback");
        return;
      }

      const webgl = supportsWebGL();
      updateCheck("webgl", webgl ? "ok" : "error");

      const [model, api] = await Promise.all([
        modelIsReachable(),
        apiIsHealthy(),
      ]);

      updateCheck("model", model ? "ok" : "error");
      updateCheck("api", api ? "ok" : "error");

      if (webgl && model && api) {
        await finish("3d", "ready");
      } else {
        await finish("list", "fallback");
      }
    };

    void run();

    return () => {
      cancelled = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [open, onResolved]);

  if (!open) return null;

  return (
    <div className="three-d-gate-backdrop" role="presentation">
      <section
        className="three-d-gate-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Vérification de la disponibilité de la supervision 3D"
      >
        <button
          type="button"
          className="three-d-gate-close"
          onClick={onClose}
          aria-label="Fermer"
          disabled={phase === "ready" || phase === "fallback"}
        >
          <X size={18} />
        </button>

        <header className="three-d-gate-head">
          <div className="three-d-gate-visual">
            <div className="three-d-gate-loader3d" aria-hidden="true">
              <span className="three-d-gate-loader-ring ring-a" />
              <span className="three-d-gate-loader-ring ring-b" />
              <span className="three-d-gate-loader-ring ring-c" />
              <span className="three-d-gate-loader-core">
                <Box size={26} />
              </span>
            </div>
          </div>

          <div className="three-d-gate-head-copy">
            <span className="section-kicker">SUPERVISION 3D</span>
            <h2>Préparation de la vue immersive</h2>
            <p>
              I-BEE vérifie la disponibilité technique de la scène 3D,
              puis attend quelques secondes pour afficher un chargement lisible
              avant d’ouvrir automatiquement la vue la plus adaptée.
            </p>

            <div className="three-d-gate-progress-wrap">
              <div className="three-d-gate-progress-topline">
                <strong>Chargement de la supervision</strong>
                <span>
                  {phase === "checking" || phase === "idle"
                    ? `${secondsLeft} s restantes`
                    : phase === "ready"
                    ? "Vue 3D prête"
                    : "Bascule vers la vue Liste"}
                </span>
              </div>

              <div className="three-d-gate-progressbar">
                <span style={{ width: `${progressPercent}%` }} />
              </div>

              <small>{progressPercent}%</small>
            </div>
          </div>
        </header>

        {!operational && <div className="three-d-gate-checks">
          {checks.map(({ id, label, description, Icon, state }) => (
            <article key={id} className={`three-d-gate-check ${state}`}>
              <span className="three-d-gate-check-icon">
                <Icon size={18} />
              </span>

              <div>
                <b>{label}</b>
                <small>{description}</small>
              </div>

              <span className="three-d-gate-check-status">
                {statusIcon(state)}
                <em>
                  {state === "ok"
                    ? "Disponible"
                    : state === "disabled"
                    ? "Désactivé"
                    : state === "error"
                    ? "Indisponible"
                    : "Vérification"}
                </em>
              </span>
            </article>
          ))}
        </div>}

        {!operational && <footer className={`three-d-gate-result ${phase}`}>
          {phase === "checking" || phase === "idle" ? (
            <>
              <LoaderCircle className="three-d-gate-spin" size={19} />
              <div>
                <b>Chargement visuel en cours</b>
              </div>
            </>
          ) : phase === "ready" ? (
            <>
              <CheckCircle2 size={20} />
              <div>
                <b>Vue 3D disponible</b>
                <span>Ouverture de la supervision 3D…</span>
              </div>
            </>
          ) : (
            <>
              <ListChecks size={20} />
              <div>
                <b>La vue Liste prend le relais</b>
                <span>
                  {failed
                    ? "Un prérequis 3D n’est pas disponible. La supervision reste exploitable en mode Liste."
                    : "Ouverture de la vue Liste…"}
                </span>
              </div>
            </>
          )}
        </footer>}
      </section>
    </div>
  );
}
