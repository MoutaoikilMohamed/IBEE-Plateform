import { useEffect, useMemo, useRef, useState } from "react";
import { MessageCircleMore } from "lucide-react";
import OperationalTwinScene from "../twin3d/OperationalTwinScene";
import "./unityOperationalTwin.css";

const BUILD_ROOT = "/unity/operational-twin/Build";
const BUILD_NAME = "operational-twin";
const LOADER_URL = `${BUILD_ROOT}/${BUILD_NAME}.loader.js`;

function loadUnityLoader() {
  if (typeof window.createUnityInstance === "function") return Promise.resolve();
  const existing = document.querySelector(`script[src="${LOADER_URL}"]`);
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = LOADER_URL;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Le build Unity WebGL est introuvable."));
    document.head.appendChild(script);
  });
}

function toUnityState({ health, connectivity, selectedSensor, sensorStates, mode }) {
  return {
    mode,
    health,
    connectivity,
    selectedSensor: selectedSensor || "",
    signals: Object.entries(sensorStates).map(([signalType, value]) => ({
      signalType,
      state: value?.state || "normal",
    })),
  };
}

export default function UnityOperationalTwinScene({
  selectedSensor,
  health = "normal",
  connectivity = "online",
  sensorStates = {},
  onSelect,
  onAddAnnotation,
  messageCount = 0,
  onOpenMessages,
  mode = "operational",
}) {
  const canvasRef = useRef(null);
  const unityRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  const [status, setStatus] = useState("loading");
  const [progress, setProgress] = useState(0);
  const viewModel = useMemo(
    () => toUnityState({ health, connectivity, selectedSensor, sensorStates, mode }),
    [health, connectivity, selectedSensor, sensorStates, mode],
  );

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (mode === "biological") {
      setStatus("fallback");
      return undefined;
    }

    let cancelled = false;
    setStatus("loading");
    window.IbeeUnitySignalSelected = (signalType) => onSelectRef.current?.(signalType);

    const start = async () => {
      try {
        await loadUnityLoader();
        if (cancelled || !canvasRef.current) return;
        const instance = await window.createUnityInstance(canvasRef.current, {
          dataUrl: `${BUILD_ROOT}/${BUILD_NAME}.data`,
          frameworkUrl: `${BUILD_ROOT}/${BUILD_NAME}.framework.js`,
          codeUrl: `${BUILD_ROOT}/${BUILD_NAME}.wasm`,
          streamingAssetsUrl: `${BUILD_ROOT}/StreamingAssets`,
          companyName: "I-BEE",
          productName: "Operational Twin",
          productVersion: "1.0.0",
        }, (nextProgress) => setProgress(Math.round(nextProgress * 100)));
        if (cancelled) {
          await instance.Quit();
          return;
        }
        unityRef.current = instance;
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("fallback");
      }
    };
    start();

    return () => {
      cancelled = true;
      window.IbeeUnitySignalSelected = undefined;
      const instance = unityRef.current;
      unityRef.current = null;
      if (instance) instance.Quit();
    };
  }, [mode]);

  useEffect(() => {
    if (status !== "ready" || !unityRef.current) return;
    unityRef.current.SendMessage("OperationalTwinController", "ApplyTwinState", JSON.stringify(viewModel));
  }, [status, viewModel]);

  const openAnnotation = (event) => {
    if (!onAddAnnotation) return;
    event.preventDefault();
    onAddAnnotation();
  };

  if (status === "fallback") {
    return <OperationalTwinScene
      selectedSensor={selectedSensor}
      health={health}
      connectivity={connectivity}
      sensorStates={sensorStates}
      onSelect={onSelect}
      onAddAnnotation={onAddAnnotation}
      messageCount={messageCount}
      onOpenMessages={onOpenMessages}
      mode={mode}
    />;
  }

  return <div className="unity-operational-twin" aria-label={mode === "operational" ? "Scène 3D opérationnelle de la ruche" : "Scène Unity WebGL de la ruche"} onContextMenu={openAnnotation}>
    <canvas ref={canvasRef} className="unity-operational-twin-canvas" />
    {onOpenMessages && <button type="button" className="unity-hive-messages" onClick={onOpenMessages} aria-label={`Ouvrir les messages de la ruche (${messageCount})`} title="Messages liés à la ruche">
      <MessageCircleMore size={18}/><span>{messageCount}</span>
    </button>}
    {status === "loading" && <div className="unity-operational-twin-loading" aria-live="polite">
      <span>CHARGEMENT DE LA SCÈNE UNITY</span>
      <b>{progress}%</b>
      <i><em style={{ width: `${progress}%` }} /></i>
    </div>}
    <span className="unity-operational-twin-hint">Glisser pour tourner · Molette pour zoomer · Cliquer un composant</span>
  </div>;
}
