import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Clock3, Expand, FileText, ShieldCheck } from "lucide-react";

import { getApiculteurOperationalTwins } from "../../api/operationalTechnician";
import BiologicalObservationPanel from "../../features/biologicalState/BiologicalObservationPanel";
import OperationalTwinFleetWorkspace from "../../features/operationalTwin/OperationalTwinFleetWorkspace";
import { FleetTwinDrilldown } from "../Technician/OperationalPages";
import "../../features/operationalTwin/operationalTwinDrilldown.css";
import "../../features/operationalTwin/operationalTwinImmersive.css";
import "../../features/operationalTwin/operationalTwinLayout.css";
import "../Technician/operationalShell.css";
import "./ApiculteurOperationalTwinPage.css";

function formatTime(value) {
  if (!value) return "--:--";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "--:--" : new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(date);
}

function Metric({ label, value, tone = "" }) {
  return <article className={`operational-metric ${tone}`}>
    <small>{label}</small><b>{value}</b>
  </article>;
}

export default function ApiculteurOperationalTwinPage() {
  const { apiculteurId, hiveId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const base = `/apiculteurs/${apiculteurId}/digital-twin`;
  const [data, setData] = useState({ twins: [] });
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [fullscreen, setFullscreen] = useState(false);
  const [actions, setActions] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const next = await getApiculteurOperationalTwins(apiculteurId);
        if (active) { setData(next); setError(""); }
      } catch (requestError) {
        if (active) setError(requestError?.response?.data?.detail || "Impossible de charger vos projections opérationnelles.");
      }
    };
    load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [apiculteurId]);

  const isDetail = Boolean(hiveId) || location.pathname.endsWith("/ruche");
  const twin = useMemo(() => data.twins.find((item) => String(item.hive_id) === String(hiveId)) || data.twins[0], [data.twins, hiveId]);

  if (error) return <section className="operational-shell"><p className="operational-empty">{error}</p></section>;
  if (!data.twins.length) return <section className="operational-shell"><p className="operational-empty">Aucune ruche opérationnelle n'est disponible pour votre coopérative.</p></section>;

  if (!isDetail || !twin) return <section className="operational-shell apiculteur-twin-space">
    <header className="operational-page-heading">
      <div><span className="section-kicker">SUPERVISION OPERATIONNELLE</span><h1>Mes ruches projetées</h1><p>Consultez l'état fiable de vos ruches et ouvrez une ruche pour voir ses signaux.</p></div>
      <button type="button" className="operational-action" onClick={() => setFullscreen((current) => !current)}><Expand size={17}/>{fullscreen ? "Réduire" : "Agrandir"}</button>
    </header>
    <OperationalTwinFleetWorkspace
      twins={data.twins}
      beekeeper="all"
      severity={severity}
      query={query}
      beekeeperOf={() => "Mes ruches"}
      hideBeekeeperFilter
      onSeverityChange={setSeverity}
      onQueryChange={setQuery}
      onSelectHive={(selectedHiveId) => navigate(`${base}/${selectedHiveId}`)}
      onExpand={() => setFullscreen((current) => !current)}
      fullscreen={fullscreen}
    />
  </section>;

  return <section className="operational-shell apiculteur-twin-space">
    <header className="operational-page-heading twin-detail-heading">
      <div><span className="section-kicker">OPERATIONAL TWIN · LECTURE</span><h1>{twin.hive_name}</h1><p>Etat opérationnel construit uniquement à partir des observations fiables.</p></div>
      <div className="operational-page-actions">
        <button type="button" className="operational-action" onClick={() => navigate(base)}><ArrowLeft size={17}/>Retour au rucher</button>
        <button type="button" className="operational-action" disabled={!actions?.canReplay} onClick={() => actions?.toggleReplay?.()}><Clock3 size={17}/>{actions?.replayOpen ? "Fermer le replay" : "Replay"}</button>
        <button type="button" className="operational-action" onClick={() => actions?.generateReport?.()}><FileText size={17}/>Rapport de la ruche</button>
      </div>
    </header>
    <div className="operational-metrics-row">
      <Metric label="Sévérité globale" value={twin.global_severity} tone={String(twin.global_severity || "").toLowerCase()} />
      <Metric label="Dernière observation" value={formatTime(twin.last_observed_at)} />
      <Metric label="Révision" value={twin.revision || 0} />
      <Metric label="Politique active" value={twin.policy_version || "—"} />
      <Metric label="Signaux fiables" value={`${twin.signals?.length || 0} / 5`} tone="normal" />
    </div>
    <div className="apiculteur-readonly-note"><ShieldCheck size={17}/>Mode lecture: aucune simulation, annotation, création d'incident ou demande de vérification n'est disponible.</div>
    <FleetTwinDrilldown twin={twin} readOnly onActionsReady={setActions} />
    <BiologicalObservationPanel hiveId={twin.hive_id} />
  </section>;
}
