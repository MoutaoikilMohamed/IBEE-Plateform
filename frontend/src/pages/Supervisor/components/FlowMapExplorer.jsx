import { useEffect } from "react";
import {
  ArrowRight, Box, Braces, CheckCircle2, ClipboardCheck, Database,
  FileCheck2, FileJson, Fingerprint, GitBranch, RadioTower, Router,
  ShieldAlert, ShieldCheck, X,
} from "lucide-react";

const stages = [
  {
    id: "sources",
    step: "01",
    title: "Sources IoT",
    component: "ChirpStack · MQTT · Simulateur",
    input: "Payload externe",
    output: "RawIoTEnvelope",
    detail: "La trame conserve sa source, son type d'événement, sa version de schéma et le payload brut.",
    icon: RadioTower,
    tone: "orange",
  },
  {
    id: "mapping",
    step: "02",
    title: "Contrat + Adapter",
    component: "SourceContractValidator · SourceAdapterRegistry",
    input: "RawIoTEnvelope",
    output: "MeasurementCommand",
    detail: "Le contrat vérifie la structure ; l'adaptateur transforme ensuite le format technique en commande canonique.",
    icon: FileJson,
    tone: "blue",
  },
  {
    id: "flow-detail",
    step: "03",
    title: "Idempotence",
    component: "IdempotencyGuard · processed_events",
    input: "MeasurementCommand",
    output: "NEW · DUPLICATE · CONFLICT",
    detail: "Une transaction PostgreSQL compare l'identité de l'événement et son hash avant tout effet métier.",
    icon: Fingerprint,
    tone: "purple",
  },
  {
    id: "validation",
    step: "04",
    title: "Validation",
    component: "ValidationEngine · DecisionPolicy",
    input: "Commande nouvelle",
    output: "ACCEPTED · SUSPICIOUS · REJECTED",
    detail: "Les règles qualité, physiques et temporelles produisent une décision traçable et versionnée.",
    icon: ClipboardCheck,
    tone: "green",
  },
  {
    id: "twins",
    step: "05",
    title: "Projection HiveTwin",
    component: "PersistenceCoordinator · TwinProjectionService",
    input: "Mesure ACCEPTED",
    output: "HiveTwin + TwinEvent",
    detail: "Seule une mesure acceptée est persistée puis projette l'état opérationnel fiable de la ruche.",
    icon: ShieldCheck,
    tone: "purple",
  },
];

const routePoints = {
  sources: [
    { label: "Capteurs IoT", icon: RadioTower },
    { label: "Gateway / Broker", icon: Router },
    { label: "Payload brut", icon: FileJson },
  ],
  mapping: [
    { label: "RawIoTEnvelope", icon: FileJson },
    { label: "Adapter", icon: GitBranch },
    { label: "Commande canonique", icon: Braces },
  ],
  "flow-detail": [
    { label: "Commande", icon: Braces },
    { label: "IdempotencyGuard", icon: Fingerprint },
    { label: "Événement unique", icon: FileCheck2 },
  ],
  validation: [
    { label: "Événement unique", icon: FileCheck2 },
    { label: "Moteur de validation", icon: ClipboardCheck },
    { label: "DecisionPolicy", icon: ShieldCheck },
  ],
  twins: [
    { label: "Mesure ACCEPTED", icon: CheckCircle2 },
    { label: "ProjectionService", icon: Database },
    { label: "HiveTwin", icon: Box },
  ],
};

function branchValue(value) {
  return value ?? "—";
}

function StageRoute({ stage }) {
  const points = routePoints[stage.id];
  return <>
    <div className="flow-explorer-columns" aria-hidden="true"><span>ENTRÉE</span><span>COMPOSANT</span><span>SORTIE</span></div>
    <div className="flow-explorer-route">
      {points.map((point, index) => {
        const Icon = point.icon;
        return <div className="flow-explorer-route-point" key={point.label}>
          <span><Icon /></span>
          <small>{point.label}</small>
          {index < points.length - 1 && <i aria-hidden="true" />}
        </div>;
      })}
    </div>
  </>;
}

export default function FlowMapExplorer({ go, onClose, summary, candidateCount, isLive }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const quarantineCount = summary
    ? (summary.technical_quarantines || 0) + (summary.rejected || 0)
    : null;
  const openPage = (screen) => {
    onClose();
    go(screen);
  };
  const branches = [
    {
      label: "ACCEPTED",
      detail: "Measurement -> TwinProjectionService -> HiveTwin",
      count: summary?.accepted,
      icon: CheckCircle2,
      tone: "accepted",
      screen: "twins",
    },
    {
      label: "CANDIDATE",
      detail: "ObservationCandidate -> revue superviseur",
      count: candidateCount,
      icon: ShieldAlert,
      tone: "suspicious",
      screen: "suspicious",
    },
    {
      label: "QUARANTAINE",
      detail: "IngestionQuarantine + ValidationTrace -> aucun impact Twin",
      count: quarantineCount,
      icon: ShieldAlert,
      tone: "rejected",
      screen: "validation",
    },
    {
      label: "DOUBLON",
      detail: "processed_events -> arrêt sans mesure ni TwinEvent",
      count: summary?.duplicates,
      icon: Database,
      tone: "neutral",
      screen: "flow-detail",
    },
  ];

  return <div className="flow-explorer-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="flow-explorer" role="dialog" aria-modal="true" aria-labelledby="flow-explorer-title" onMouseDown={(event) => event.stopPropagation()}>
      <header className="flow-explorer-header">
        <div>
          <span className="section-kicker">CARTOGRAPHIE DÉTAILLÉE</span>
          <h2 id="flow-explorer-title">Parcours opérationnel d'une mesure IoT</h2>
          <p>Chaque étape montre son entrée, son composant applicatif et sa sortie métier.</p>
        </div>
        <div className="flow-explorer-actions">
          <span className={isLive ? "live-dot" : "muted-count"}>{isLive ? "Flux connecté" : "En attente de données"}</span>
          <button type="button" className="icon-btn" aria-label="Fermer la cartographie" onClick={onClose}><X size={18} /></button>
        </div>
      </header>

      <div className="flow-explorer-body">
        <section className="flow-explorer-stages" aria-label="Étapes du pipeline de données">
          {stages.map((stage, index) => {
            const Icon = stage.icon;
            return <div className="flow-explorer-stage-wrap" key={stage.step}>
              <button type="button" className={`flow-explorer-stage ${stage.tone}`} onClick={() => openPage(stage.id)}>
                <span className="flow-explorer-step">{stage.step}</span>
                <span className="flow-explorer-icon"><Icon /></span>
                <div className="flow-explorer-content">
                  <strong>{stage.title}</strong>
                  <small>{stage.component}</small>
                  <StageRoute stage={stage} />
                  <span className="flow-explorer-io"><b>Entrée</b>{stage.input}</span>
                  <span className="flow-explorer-io"><b>Sortie</b>{stage.output}</span>
                  <p>{stage.detail}</p>
                </div>
              </button>
              {index < stages.length - 1 && <ArrowRight className="flow-explorer-arrow" aria-hidden="true" />}
            </div>;
          })}
        </section>

        <section className="flow-explorer-branches" aria-label="Issues de traitement">
          <div className="flow-explorer-branch-title"><Braces /> Décisions et effets persistés</div>
          <div className="flow-explorer-branch-grid">
            {branches.map(({ label, detail, count, icon: Icon, tone, screen }) => <button type="button" className={`flow-explorer-branch ${tone}`} key={label} onClick={() => openPage(screen)}>
              <span><Icon /><b>{label}</b></span>
              <p>{detail}</p>
              <strong>{branchValue(count)}</strong>
              <ArrowRight />
            </button>)}
          </div>
        </section>

        <aside className="flow-explorer-legend" aria-label="Légende des flux">
          <span><i className="accepted" /> Mesure fiable : persistance et mise à jour du Twin.</span>
          <span><i className="suspicious" /> Mesure à confirmer : le Twin conserve son état précédent.</span>
          <span><i className="rejected" /> Mesure isolée : une trace explique le rejet ou le conflit.</span>
          <span><i className="neutral" /> Événement sans effet : doublon identifié avant la validation.</span>
        </aside>
      </div>
    </section>
  </div>;
}
