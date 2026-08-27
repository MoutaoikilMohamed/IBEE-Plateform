import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  BrainCircuit,
  ChevronRight,
  ClipboardCheck,
  History,
  MessageSquareText,
  CheckCircle2,
  Clock3,
  ShieldAlert,
  SlidersHorizontal,
  Zap,
} from "lucide-react";

import {
  getBiologicalInsight,
  getHiveHistory,
  getHiveLatest,
} from "../../api/hives";

import {
  subscribeToBiologicalProfileActivation,
} from "../biologicalState/profileActivationEvents";

import SmartToolWorkspace from "./SmartToolWorkspace";

import "./operationalTwinToolbox.css";

const TOOL_ITEMS = [
  {
    id: "summary",
    title: "Synthèse de la ruche",
    description:
      "Produire une lecture synthétique des mesures disponibles.",
    Icon: BrainCircuit,
    tone: "summary",
  },
  {
    id: "playback",
    title: "Playback des états",
    description:
      "Rejouer les changements d’état opérationnels de la ruche.",
    Icon: History,
    tone: "playback",
  },
  {
    id: "simulation",
    title: "Simulation isolée",
    description: "Tester un scénario sans modifier l’état opérationnel.",
    Icon: SlidersHorizontal,
    tone: "simulation",
  },
  {
    id: "report",
    title: "Rapport état de ruche",
    description:
      "Préparer un résumé à partager ou exporter.",
    Icon: ClipboardCheck,
    tone: "report",
  },
  {
    id: "messages",
    title: "Messagerie intelligente",
    description: "Échanger autour de la ruche et de ses observations.",
    Icon: MessageSquareText,
    tone: "messages",
  },
];

const operational = false;

const DEMO_SNAPSHOTS = [
  { temperature_c: 34.2, humidity_pct: 62, weight_kg: 41.8, battery_v: 3.9, sound_level: 45, door_open: false },
  { temperature_c: 38.5, humidity_pct: 58, weight_kg: 40.9, battery_v: 3.8, sound_level: 49, door_open: false },
  { temperature_c: 33.8, humidity_pct: 71, weight_kg: 42.4, battery_v: 3.2, sound_level: 52, door_open: false },
];

function timeLabel(value) {
  if (!value) return "non disponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "non disponible";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(parsed);
}

function snapshotFor(hiveId) {
  const seed = String(hiveId || "ibee")
    .split("")
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return DEMO_SNAPSHOTS[seed % DEMO_SNAPSHOTS.length];
}

function buildDemoHistory(hiveId) {
  const base = snapshotFor(hiveId);
  const seed = String(hiveId || "ibee")
    .split("")
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const now = Date.now();
  const doorWarning = seed % 2 === 0;

  return [
    {
      id: `demo-${hiveId}-1`,
      ts: new Date(now - 36 * 60 * 1000).toISOString(),
      observed_at: new Date(now - 36 * 60 * 1000).toISOString(),
      temperature_c: Number((base.temperature_c - 1.8).toFixed(1)),
      humidity_pct: Math.max(35, Math.round(base.humidity_pct - 9)),
      weight_kg: Number((base.weight_kg + 0.4).toFixed(1)),
      battery_v: Number(base.battery_v.toFixed(1)),
      sound_level: Math.max(35, Math.round(base.sound_level - 7)),
      door_open: false,
    },
    {
      id: `demo-${hiveId}-2`,
      ts: new Date(now - 18 * 60 * 1000).toISOString(),
      observed_at: new Date(now - 18 * 60 * 1000).toISOString(),
      temperature_c: Number((base.temperature_c + 3.1).toFixed(1)),
      humidity_pct: Math.min(94, Math.round(base.humidity_pct + 18)),
      weight_kg: Number((base.weight_kg - 0.3).toFixed(1)),
      battery_v: Number(Math.max(3, base.battery_v - 0.7).toFixed(1)),
      sound_level: Math.round(base.sound_level + 22),
      door_open: doorWarning,
    },
    {
      id: `demo-${hiveId}-3`,
      ts: new Date(now - 4 * 60 * 1000).toISOString(),
      observed_at: new Date(now - 4 * 60 * 1000).toISOString(),
      temperature_c: base.temperature_c,
      humidity_pct: base.humidity_pct,
      weight_kg: base.weight_kg,
      battery_v: base.battery_v,
      sound_level: base.sound_level,
      door_open: base.door_open,
    },
  ];
}

function recordKey(record) {
  return `${record?.id || ""}-${record?.ts || record?.observed_at || record?.received_at || ""}`;
}

function distinctRecords(records) {
  return [...new Map(records.filter(Boolean).map((record) => [recordKey(record), record])).values()];
}

function useBiologicalContext(hiveId, operationalMode = false) {
  const initialDemoHistory = useMemo(() => buildDemoHistory(hiveId), [hiveId]);
  const [context, setContext] = useState(() => ({
    hiveId,
    status: "loading",
    measurement: initialDemoHistory.at(-1) || null,
    insight: null,
    history: initialDemoHistory,
    source: "demo",
  }));

  const refresh = useCallback(() => {
    if (operationalMode) return Promise.resolve(null);
    const demoHistory = buildDemoHistory(hiveId);
    const demoMeasurement = demoHistory.at(-1) || null;

    setContext((current) => ({
      ...current,
      hiveId,
      status: current.hiveId === hiveId && current.measurement ? current.status : "loading",
      measurement:
        current.hiveId === hiveId && current.measurement
          ? current.measurement
          : demoMeasurement,
      history:
        current.hiveId === hiveId && current.history?.length
          ? current.history
          : demoHistory,
      source: current.hiveId === hiveId && current.source ? current.source : "demo",
    }));

    return Promise.allSettled([
      getHiveLatest(hiveId),
      getBiologicalInsight(hiveId),
      getHiveHistory(hiveId, 96),
    ])
      .then(([latestResult, insightResult, historyResult]) => {
        const persistedHistory = historyResult.status === "fulfilled"
          ? Array.isArray(historyResult.value)
            ? historyResult.value
            : historyResult.value?.items || []
          : [];

        const persistedLatest = [...persistedHistory]
          .sort((left, right) => Number(left?.id || 0) - Number(right?.id || 0))
          .at(-1) || null;

        const mergedHistory = distinctRecords([
          ...(persistedHistory.length ? persistedHistory : demoHistory),
          ...(latestResult.status === "fulfilled" ? [latestResult.value] : []),
        ]);

        const hasRemotePayload = latestResult.status === "fulfilled" || historyResult.status === "fulfilled";
        const latestMeasurement = latestResult.status === "fulfilled"
          ? latestResult.value
          : persistedLatest || (hasRemotePayload ? null : demoMeasurement);

        const next = {
          hiveId,
          status: hasRemotePayload ? "ready" : "fallback",
          measurement: latestMeasurement,
          insight: insightResult.status === "fulfilled" ? insightResult.value : null,
          history: mergedHistory,
          source: hasRemotePayload ? "api" : "demo",
        };

        setContext(next);
        return next;
      })
      .catch(() => {
        const next = {
          hiveId,
          status: "fallback",
          measurement: demoMeasurement,
          insight: null,
          history: demoHistory,
          source: "demo",
        };
        setContext(next);
        return next;
      });
  }, [hiveId, operationalMode]);

  useEffect(() => {
    if (operationalMode) return undefined;
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh, operationalMode]);

  useEffect(() => subscribeToBiologicalProfileActivation((detail) => {
    if (operationalMode) return undefined;
    if ((detail?.hiveIds || []).some((id) => Number(id) === Number(hiveId))) {
      void refresh();
    }
  }), [hiveId, refresh, operationalMode]);

  return { ...context, refresh };
}

function SmartToolsPanel({ biological, onSelect, operationalMode = false }) {
  const statusLabel = operationalMode ? "DISPONIBLES" : biological.status === "loading"
    ? "LECTURE..."
    : "DISPONIBLES";

  const note = operationalMode
    ? "5 signaux opérationnels · données disponibles"
    : biological.measurement
    ? biological.source === "demo" && biological.status !== "loading"
      ? `Lecture actuelle · ${timeLabel(biological.measurement.ts || biological.measurement.observed_at)}`
      : `Dernière lecture : ${timeLabel(biological.measurement.ts || biological.measurement.observed_at)}`
    : "Aucune mesure biologique exploitable n'est disponible.";

  return (
    <div className="twin-toolbox-menu">
      <header className="twin-toolbox-intro">
        <span className="twin-toolbox-intro-icon">
          <BrainCircuit size={19} />
        </span>

        <div>
          <span className="section-kicker">BOÎTE À OUTILS</span>
          <h2>Panneau intelligent de la ruche</h2>
          <p>
            {operationalMode ? "Consulter la synthèse et les états résultants de la ruche." : "Analyser, rejouer, discuter et simuler autour des observations biologiques."}
          </p>
        </div>
      </header>

      <div className={`twin-toolbox-state ${biological.source === "demo" ? "is-demo" : ""}`}>
        <small>{operationalMode ? "ÉTATS OPÉRATIONNELS" : "OBSERVATIONS BIOLOGIQUES"}</small>

        <b className={biological.status === "loading" ? "warning" : "normal"}>
          {statusLabel}
        </b>

        <span>{note}</span>
      </div>

      <nav aria-label={operationalMode ? "Outils de supervision opérationnelle" : "Outils d'analyse biologique"}>
        {TOOL_ITEMS.filter((tool) => !operationalMode || ["summary", "playback", "report"].includes(tool.id)).map((tool) => (
          <button
            type="button"
            key={tool.id}
            className={`twin-toolbox-action twin-toolbox-action--${tool.tone}`}
            onClick={() => onSelect(tool.id)}
          >
            <span
              className={`twin-toolbox-tool-icon twin-toolbox-tool-icon--${tool.tone}`}
            >
              <tool.Icon size={18} />
            </span>

            <span className="twin-toolbox-tool-copy">
              <b>{tool.title}</b>
              <small>{tool.description}</small>
            </span>

            <span className="twin-toolbox-tool-arrow" aria-hidden="true">
              <ChevronRight size={18} />
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function OperationalSummaryPanel({ twin, onBack }) {
  const signals = twin.signals || [];
  const signalLabels = { LID_CLOSED: "Porte", MAIN_POWER_PRESENT: "Alim. principale", BACKUP_POWER_AVAILABLE: "Alim. secondaire", POWER_VOLTAGE: "Tension", COMMUNICATION_AVAILABILITY: "Disponibilité" };
  const counts = signals.reduce((result, signal) => {
    const state = String(signal.local_severity || "NORMAL").toUpperCase();
    const key = state === "CRITICAL" ? "critical" : state === "WARNING" ? "warning" : "normal";
    result[key] += 1;
    return result;
  }, { normal: 0, warning: 0, critical: 0 });
  const main = signals.find((signal) => signal.signal_type === "MAIN_POWER_PRESENT");
  const backup = signals.find((signal) => signal.signal_type === "BACKUP_POWER_AVAILABLE");
  const cause = signals.find((signal) => signal.local_severity !== "NORMAL");
  const state = twin.global_severity === "CRITICAL" ? "CRITIQUE" : twin.global_severity === "WARNING" ? "À SURVEILLER" : "NORMAL";
  const cards = [
    ["État global", state, twin.global_severity === "CRITICAL" ? "critical" : twin.global_severity === "WARNING" ? "warning" : "normal", ShieldAlert],
    ["Cause principale", cause ? `${signalLabels[cause.signal_type] || cause.signal_type} · ${cause.current_state}` : "Aucune anomalie", cause ? "warning" : "normal", cause ? ShieldAlert : CheckCircle2],
    ["Alimentation active", main?.current_state === "Disponible" ? "Principale" : backup?.current_state === "Disponible" ? "Secondaire" : "Aucune", "normal", Zap],
    ["Dernière actualisation", timeLabel(twin.last_projected_at), "neutral", Clock3],
  ];
  return <div className="operational-summary-panel">
    <header className="operational-summary-heading"><div><span className="section-kicker">PANNEAU DE SYNTHÈSE</span><h2>Synthèse opérationnelle</h2><p>{twin.hive_name} · état courant</p></div><button type="button" onClick={onBack}>Retour aux options</button></header>
    <div className="operational-summary-cards">{cards.map(([label, value, cardTone, Icon]) => <article key={label} className={`operational-summary-card ${cardTone}`}><span><Icon size={17} /></span><small>{label}</small><b>{value}</b></article>)}</div>
    <section className="operational-summary-counts"><div><small>COMPTE DES ÉTATS</small><h3>Signaux évalués</h3></div><div className="operational-count-list"><b className="normal"><i />{counts.normal} normaux</b><b className="warning"><i />{counts.warning} à surveiller</b><b className="critical"><i />{counts.critical} critiques</b></div></section>
  </div>;
}

export default function OperationalTwinToolbox({
  twin,
  operational: operationalProp = operational,
  onBiologicalSnapshot,
  onBiologicalHistory,
  onBiologicalInsight,
  onSelectBiologicalHistory,
  onOpenMessaging,
  onOpenPlayback,
  onOpenSimulation,
}) {
  const [selectedTool, setSelectedTool] = useState(null);
  const operationalMode = operationalProp === true;
  const biological = useBiologicalContext(twin.hive_id, operationalMode);

  const handleToolSelect = (toolId) => {
    if (!operationalMode && toolId === "messages") {
      onOpenMessaging?.();
      return;
    }

    if (toolId === "playback") {
      onOpenPlayback?.();
      return;
    }

    if (!operationalMode && toolId === "simulation") {
      onOpenSimulation?.();
      return;
    }

    setSelectedTool(toolId);
  };

  useEffect(() => {
    onBiologicalSnapshot?.(biological.measurement);
  }, [biological.measurement, onBiologicalSnapshot]);

  useEffect(() => {
    onBiologicalInsight?.(biological.insight);
  }, [biological.insight, onBiologicalInsight]);

  useEffect(() => {
    const records = distinctRecords([...(biological.history || []), biological.measurement]);
    onBiologicalHistory?.(records);
  }, [biological.history, biological.measurement, onBiologicalHistory]);

  return (
    <div
      key={selectedTool || "menu"}
      className="twin-workspace-transition"
    >
      {selectedTool === "summary" && operationalMode ? (
        <OperationalSummaryPanel twin={twin} onBack={() => setSelectedTool(null)} />
      ) : selectedTool ? (
        <SmartToolWorkspace
          tool={selectedTool}
          twin={twin}
          biological={biological}
          operational={operationalMode}
          onClose={() => setSelectedTool(null)}
          onRefresh={biological.refresh}
          onSelectHistory={onSelectBiologicalHistory}
        />
      ) : (
        <SmartToolsPanel
          biological={biological}
          onSelect={handleToolSelect}
          operationalMode={operationalMode}
        />
      )}
    </div>
  );
}
