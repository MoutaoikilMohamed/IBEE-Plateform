import { useEffect, useState } from "react";
import {
  BrainCircuit,
  ClipboardCheck,
  GitCompareArrows,
  History,
  SearchCheck,
} from "lucide-react";
import { getBiologicalInsight, getHiveHistory, getHiveLatest } from "../../api/hives";
import SmartToolWorkspace from "./SmartToolWorkspace";
import "./operationalTwinToolbox.css";

const TOOL_ITEMS = [
  { id: "summary", title: "Synthese intelligente", description: "Lire les mesures biologiques disponibles de la ruche.", Icon: BrainCircuit },
  { id: "explain", title: "Pourquoi cette lecture ?", description: "Identifier les mesures biologiques qui meritent l'attention.", Icon: SearchCheck },
  { id: "history", title: "Resumer l'historique", description: "Lire les variations de mesures sans ouvrir tout l'historique.", Icon: History },
  { id: "compare", title: "Comparaison ciblee", description: "Comparer les mesures actuelles avec une lecture precedente.", Icon: GitCompareArrows },
  { id: "report", title: "Preparer une synthese", description: "Preparer un resume de mesures a partager ou exporter.", Icon: ClipboardCheck },
];

function timeLabel(value) {
  if (!value) return "non disponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "non disponible";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(parsed);
}

function useBiologicalContext(hiveId) {
  const [context, setContext] = useState({ hiveId: null, status: "loading", measurement: null, insight: null, history: [] });

  const refresh = () => {
    setContext((current) => ({ ...current, hiveId, status: "loading" }));
    return Promise.all([getHiveLatest(hiveId), getBiologicalInsight(hiveId), getHiveHistory(hiveId, 96)])
      .then(([measurement, insight, history]) => {
        const next = { hiveId, status: "ready", measurement, insight, history: Array.isArray(history) ? history : history?.items || [] };
        setContext(next);
        return next;
      })
      .catch(() => {
        const next = { hiveId, status: "unavailable", measurement: null, insight: null, history: [] };
        setContext(next);
        return next;
      });
  };

  useEffect(() => {
    let active = true;
    Promise.all([getHiveLatest(hiveId), getBiologicalInsight(hiveId), getHiveHistory(hiveId, 96)])
      .then(([measurement, insight, history]) => {
        if (active) setContext({ hiveId, status: "ready", measurement, insight, history: Array.isArray(history) ? history : history?.items || [] });
      })
      .catch(() => {
        if (active) setContext({ hiveId, status: "unavailable", measurement: null, insight: null, history: [] });
      });
    return () => { active = false; };
  }, [hiveId]);

  return { ...context, refresh };
}

function SmartToolsPanel({ biological, onSelect }) {
  return <div className="twin-toolbox-menu">
    <header className="twin-toolbox-intro">
      <span className="twin-toolbox-intro-icon"><BrainCircuit size={19} /></span>
      <div>
        <span className="section-kicker">BOITE A OUTILS</span>
        <h2>Boite a outils intelligente</h2>
        <p>Lire et partager les mesures biologiques de la ruche.</p>
      </div>
    </header>
    <div className="twin-toolbox-state">
      <small>OBSERVATIONS BIOLOGIQUES</small>
      <b className={biological.status === "ready" ? "normal" : "warning"}>
        {biological.status === "ready" ? "DISPONIBLES" : biological.status === "loading" ? "LECTURE..." : "INDISPONIBLES"}
      </b>
      <span>{biological.measurement ? `Derniere lecture: ${timeLabel(biological.measurement.ts || biological.measurement.observed_at)}` : "Aucune mesure biologique exploitable n'est disponible."}</span>
    </div>
    <nav aria-label="Outils d'analyse biologique">
      {TOOL_ITEMS.map((tool) => <button type="button" key={tool.id} onClick={() => onSelect(tool.id)}>
        <span className="twin-toolbox-tool-icon"><tool.Icon size={18} /></span>
        <span><b>{tool.title}</b><small>{tool.description}</small></span>
      </button>)}
    </nav>
  </div>;
}

export default function OperationalTwinToolbox({ twin, onBiologicalSnapshot, onBiologicalHistory, onSelectBiologicalHistory }) {
  const [selectedTool, setSelectedTool] = useState(null);
  const biological = useBiologicalContext(twin.hive_id);

  useEffect(() => {
    onBiologicalSnapshot?.(biological.measurement);
  }, [biological.measurement, onBiologicalSnapshot]);

  useEffect(() => {
    const records = [...(biological.history || []), biological.measurement].filter(Boolean);
    const distinct = [...new Map(records.map((record) => [`${record.id || ""}-${record.ts || record.observed_at || record.received_at || ""}`, record])).values()];
    onBiologicalHistory?.(distinct);
  }, [biological.history, biological.measurement, onBiologicalHistory]);

  return <>
    <SmartToolsPanel biological={biological} onSelect={setSelectedTool} />
    {selectedTool ? <SmartToolWorkspace
      tool={selectedTool}
      twin={twin}
      biological={biological}
      onClose={() => setSelectedTool(null)}
      onRefresh={biological.refresh}
      onSelectHistory={onSelectBiologicalHistory}
    /> : null}
  </>;
}
