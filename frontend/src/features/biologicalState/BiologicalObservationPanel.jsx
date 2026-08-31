import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BatteryCharging,
  DoorOpen,
  Droplets,
  MapPin,
  Sparkles,
  Thermometer,
  Volume2,
} from "lucide-react";
import { getBiologicalInsight, getHiveLatest } from "../../api/hives";
import { subscribeToBiologicalProfileActivation } from "./profileActivationEvents";
import "./biologicalObservationPanel.css";

function severityFor(metric, insight) {
  return insight?.issues?.find((issue) => issue.metric === metric)?.severity || "NORMAL";
}

function metricTone(severity) {
  if (severity === "CRITICAL") return "critical";
  if (["WARNING", "DEGRADED"].includes(severity)) return "warning";
  return "normal";
}

function display(value, unit) {
  return value === null || value === undefined ? "Non mesurée" : `${value}${unit}`;
}

function displayCoordinate(value) {
  return value === null || value === undefined ? "Non mesurée" : `${Number(value).toFixed(5)}°`;
}

function hasValue(value) {
  return value !== null && value !== undefined;
}

export default function BiologicalObservationPanel({ hiveId, compact = false, measurementOverride = null, sourceOverride = "" }) {
  const [measurementState, setMeasurementState] = useState(() => ({
    hiveId,
    measurement: {},
    source: "Aucune observation disponible",
    resolved: false,
  }));
  const [insight, setInsight] = useState(null);
  const [analysisState, setAnalysisState] = useState({ hiveId: null, status: "idle" });

  const refreshBiologicalContext = useCallback(async () => {
    setMeasurementState((current) => ({
      hiveId,
      measurement: current.hiveId === hiveId ? current.measurement : {},
      source: "Actualisation de la lecture biologique",
      resolved: false,
    }));
    setAnalysisState({ hiveId, status: "loading" });

    const [measurementResult, insightResult] = await Promise.allSettled([
      getHiveLatest(hiveId),
      getBiologicalInsight(hiveId),
    ]);

    if (measurementResult.status === "fulfilled") {
      setMeasurementState({
        hiveId,
        measurement: measurementResult.value,
        source: "Derniere observation biologique",
        resolved: true,
      });
    } else {
      setMeasurementState({
        hiveId,
        measurement: {},
        source: "Aucune observation disponible",
        resolved: true,
      });
    }

    if (insightResult.status === "fulfilled") {
      setInsight({ hiveId, data: insightResult.value });
      setAnalysisState({ hiveId, status: "ready" });
    } else {
      setInsight((current) => (current?.hiveId === hiveId ? null : current));
      setAnalysisState({ hiveId, status: "error" });
    }
  }, [hiveId]);

  useEffect(() => {
    void refreshBiologicalContext();
    const timer = window.setInterval(() => {
      void refreshBiologicalContext();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refreshBiologicalContext]);

  useEffect(() => subscribeToBiologicalProfileActivation((detail) => {
    const affectedHives = detail?.hiveIds || [];
    if (!affectedHives.length || affectedHives.some((id) => Number(id) === Number(hiveId))) {
      void refreshBiologicalContext();
    }
  }), [hiveId, refreshBiologicalContext]);

  const isCurrentMeasurement = measurementState.hiveId === hiveId;
  const measurement = measurementOverride || (isCurrentMeasurement ? measurementState.measurement : {});
  const source = measurementOverride ? (sourceOverride || "Mode simulation") : (isCurrentMeasurement ? measurementState.source : "Aucune observation disponible");
  const loading = !measurementOverride && (!isCurrentMeasurement || !measurementState.resolved);
  const currentInsight = insight?.hiveId === hiveId ? insight.data : null;
  const currentAnalysisState = analysisState.hiveId === hiveId ? analysisState.status : "idle";

  const metrics = useMemo(() => [
    { key: "temperature", label: "Température", value: display(measurement.temperature_c, " °C"), icon: <Thermometer size={17} />, available: hasValue(measurement.temperature_c) },
    { key: "humidity", label: "Humidité", value: display(measurement.humidity_pct, " %"), icon: <Droplets size={17} />, available: hasValue(measurement.humidity_pct) },
    { key: "latitude", label: "Latitude", value: displayCoordinate(measurement.gps_lat), icon: <MapPin size={17} />, available: hasValue(measurement.gps_lat) },
    { key: "longitude", label: "Longitude", value: displayCoordinate(measurement.gps_lng), icon: <MapPin size={17} />, available: hasValue(measurement.gps_lng) },
    { key: "battery", label: "Batterie", value: display(measurement.battery_v, " V"), icon: <BatteryCharging size={17} />, available: hasValue(measurement.battery_v) },
    { key: "door", label: "Porte", value: measurement.door_open ? "Ouverte" : "Fermée", icon: <DoorOpen size={17} />, available: typeof measurement.door_open === "boolean" },
    { key: "sound", label: "Niveau sonore", value: display(measurement.sound_level, " dB"), icon: <Volume2 size={17} />, available: hasValue(measurement.sound_level) },
  ], [measurement]);

  const requestInsight = () => refreshBiologicalContext();

  return <section className={`biological-observation-panel ${compact ? "compact" : ""}`} aria-label="Observations biologiques">
    <header className="biological-observation-head">
      <div>
        <span>OBSERVATIONS BIOLOGIQUES</span>
        <h2>Mesures de la ruche</h2>
      </div>
      <b className={loading ? "waiting" : ""}>{loading ? "Lecture..." : source}</b>
    </header>

    <div className="biological-observation-grid">
      {metrics.filter((metric) => metric.available).map(({ key, label, value, icon }) => {
        const severity = severityFor(key, currentInsight);
        return <article key={key} className={metricTone(severity)}>
          <span className="biological-metric-icon">{icon}</span>
          <div><small>{label}</small><strong>{value}</strong></div>
          {severity !== "NORMAL" && <em>{severity}</em>}
        </article>;
      })}
    </div>

    {!compact && <div className="biological-assistant">
      <div>
        <span className="biological-assistant-kicker"><Sparkles size={14} /> ANALYSE ASSISTÉE</span>
        <p>{currentInsight?.summary || "Explique les écarts et les variations observés, sans modifier les règles I-BEE."}</p>
      </div>
      <button type="button" onClick={requestInsight} disabled={currentAnalysisState === "loading" || loading}>
        <Sparkles size={16} />
        {currentAnalysisState === "loading" ? "Analyse..." : currentInsight ? "Actualiser l'analyse" : "Analyser les observations"}
      </button>
    </div>}

    {!compact && currentInsight?.changes?.length ? <ul className="biological-changes">
      {currentInsight.changes.slice(0, 3).map((change) => <li key={change}>{change}</li>)}
    </ul> : null}
    {!compact && currentAnalysisState === "error" ? <p className="biological-analysis-error">L'analyse est momentanément indisponible. Les mesures restent consultables.</p> : null}
    {!compact && currentInsight?.disclaimer ? <p className="biological-disclaimer">{currentInsight.disclaimer}</p> : null}
  </section>;
}
