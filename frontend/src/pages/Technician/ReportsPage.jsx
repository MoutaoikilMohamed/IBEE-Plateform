"use client";

import { useMemo, useState } from "react";
import {
  Bug,
  CaretRight,
  CheckCircle,
  Clock,
  FileText,
  Info,
  Play,
  WarningCircle,
} from "./phosphorShim";
import { Badge, Metric, PageHeader } from "./components/UI";
import { getTechnicianTestCampaign } from "../../api/technician";

const CATEGORY_LABELS = {
  unit: "Unitaire",
  integration: "Intégration",
  contract: "Contrat",
  functional: "Fonctionnel",
};

const PILLAR_LABELS = {
  pillar_1: "Pilier 1 · Ingestion",
  pillar_2: "Pilier 2 · Validation",
  pillar_3: "Pilier 3 · HiveTwin",
  transverse: "Transverse",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(value) {
  const seconds = Number(value || 0);
  return seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)} s`;
}

function statusTone(status) {
  if (status === "passed") return "ok";
  if (status === "skipped") return "neutral";
  return "bad";
}

function statusLabel(status) {
  return { passed: "PASS", failed: "FAIL", error: "ERROR", skipped: "IGNORÉ" }[status] || status;
}

export default function ReportsPage({ data }) {
  const latest = data?.latestTestCampaign || null;
  const campaigns = data?.testCampaigns || [];
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const campaign = selectedCampaign || latest;
  const cases = useMemo(() => campaign?.cases || [], [campaign]);
  const filteredCases = useMemo(
    () => category === "all" ? cases : cases.filter((item) => item.category === category),
    [cases, category],
  );
  const selectedCase = filteredCases.find((item) => item.id === selectedCaseId) || filteredCases[0] || null;
  const categories = [...new Set(cases.map((item) => item.category))];

  const openCampaign = async (publicId) => {
    if (publicId === latest?.public_id) {
      setSelectedCampaign(null);
      setSelectedCaseId(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setSelectedCampaign(await getTechnicianTestCampaign(publicId));
      setSelectedCaseId(null);
      setCategory("all");
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "La campagne n’a pas pu être chargée.");
    } finally {
      setLoading(false);
    }
  };

  return <div className="quality-report-page">
    <PageHeader
      eyebrow="QUALITÉ ET PREUVES"
      title="Campagnes et preuves de tests"
      subtitle="Résultats JUnit importés depuis pytest; chaque statut correspond à une exécution réelle."
      actions={<>
        <button className="btn secondary no-print" onClick={() => data.refresh?.()} disabled={loading}><Play size={17}/> Actualiser</button>
        <button className="btn primary no-print" onClick={() => window.print()} disabled={!campaign}><FileText size={17}/> Imprimer / PDF</button>
      </>}
    />

    {error && <div className="review-outcome error"><WarningCircle size={20}/><span>{error}</span></div>}

    {!campaign ? <section className="panel quality-empty">
      <FileText size={38}/><h2>Aucune campagne importée</h2><p>La prochaine exécution JUnit apparaîtra ici après son enregistrement par l’environnement local ou la CI.</p>
    </section> : <>
      <section className="campaign-identity">
        <span><small>CAMPAGNE</small><strong>{campaign.public_id}</strong><Badge tone={statusTone(campaign.status)}>{campaign.status.toUpperCase()}</Badge></span>
        <span><small>EXÉCUTION</small><strong>{formatDate(campaign.started_at)}</strong><em>{campaign.trigger_source}</em></span>
        <span><small>ENVIRONNEMENT</small><strong>{campaign.environment_label}</strong><em>{campaign.environment?.python ? `Python ${campaign.environment.python}` : "Version non renseignée"}</em></span>
        <span><small>BRANCHE</small><strong>{campaign.branch || "Non renseignée"}</strong><em>{campaign.commit_sha ? campaign.commit_sha.slice(0, 10) : "Commit non renseigné"}</em></span>
        <span><small>ARTEFACT SOURCE</small><strong>{campaign.junit_filename}</strong><em>JUnit XML</em></span>
      </section>

      <div className="quality-kpi-grid">
        <Metric icon={CheckCircle} label="Cas réussis" value={`${campaign.tests_passed} / ${campaign.tests_total}`} sub="Cas pytest collectés" tone="green"/>
        <Metric icon={Bug} label="Échecs et erreurs" value={`${campaign.tests_failed} + ${campaign.tests_errors}`} sub="FAIL + ERROR"/>
        <Metric icon={Info} label="Cas ignorés" value={campaign.tests_skipped} sub="SKIPPED" tone="blue"/>
        <Metric icon={Clock} label="Durée des cas" value={formatDuration(campaign.duration_seconds)} sub="Somme des durées JUnit"/>
      </div>

      <div className="quality-evidence-layout">
        <section className="panel campaign-cases">
          <div className="panel-head">
            <div><span className="section-kicker">CAS PYTEST</span><span className="muted-count">{filteredCases.length} affiché(s)</span></div>
            <div className="filters no-print">
              <button className={`filter ${category === "all" ? "active" : ""}`} onClick={() => setCategory("all")}>Tous</button>
              {categories.map((item) => <button className={`filter ${category === item ? "active" : ""}`} onClick={() => setCategory(item)} key={item}>{CATEGORY_LABELS[item] || item}</button>)}
            </div>
          </div>
          <div className="table-wrap"><table className="campaign-case-table"><thead><tr><th>Cas de test</th><th>Type</th><th>Périmètre</th><th>Résultat pytest</th><th>Durée</th><th/></tr></thead><tbody>
            {filteredCases.map((item) => <tr className={`click-row ${selectedCase?.id === item.id ? "selected" : ""}`} onClick={() => setSelectedCaseId(item.id)} key={item.id}>
              <td><strong>{item.name}</strong><small className="cell-sub">{item.suite_name}</small></td>
              <td>{CATEGORY_LABELS[item.category] || item.category}</td>
              <td>{PILLAR_LABELS[item.pillar] || item.pillar}</td>
              <td><Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge></td>
              <td>{formatDuration(item.duration_seconds)}</td>
              <td><CaretRight size={15}/></td>
            </tr>)}
          </tbody></table></div>
        </section>

        <aside className="panel campaign-proof">
          <div className="panel-head"><span className="section-kicker">PREUVE DU CAS</span>{selectedCase && <Badge tone={statusTone(selectedCase.status)}>{statusLabel(selectedCase.status)}</Badge>}</div>
          {!selectedCase ? <div className="empty-state small"><CheckCircle size={32}/><h3>Aucun cas dans ce filtre</h3></div> : <>
            <div className={`case-proof-hero ${selectedCase.status}`}>
              {selectedCase.status === "passed" ? <CheckCircle size={27}/> : <WarningCircle size={27}/>}<span><small>RÉSULTAT PYTEST</small><h2>{selectedCase.name}</h2><p>{selectedCase.node_id}</p></span>
            </div>
            <dl className="case-proof-facts">
              <div><dt>Type</dt><dd>{CATEGORY_LABELS[selectedCase.category] || selectedCase.category}</dd></div>
              <div><dt>Périmètre</dt><dd>{PILLAR_LABELS[selectedCase.pillar] || selectedCase.pillar}</dd></div>
              <div><dt>Durée</dt><dd>{formatDuration(selectedCase.duration_seconds)}</dd></div>
              <div><dt>Fichier</dt><dd>{selectedCase.file_path || selectedCase.classname || "Non exposé par JUnit"}</dd></div>
            </dl>
            {selectedCase.failure_message ? <div className="case-failure"><strong>Échec obtenu</strong><pre>{selectedCase.failure_message}</pre></div> : <div className="case-pass-proof"><ShieldCheckIcon/><span><strong>Résultat conforme</strong><small>Le cas s’est terminé sans failure, error ou skip dans l’artefact JUnit.</small></span></div>}
            {selectedCase.captured_output && <details className="case-output"><summary>Sortie capturée</summary><pre>{selectedCase.captured_output}</pre></details>}
          </>}
        </aside>
      </div>

      <section className="panel campaign-history">
        <div className="panel-head"><div><span className="section-kicker">HISTORIQUE DES CAMPAGNES</span><span className="muted-count">{campaigns.length} campagne(s)</span></div></div>
        <div className="table-wrap"><table><thead><tr><th>Campagne</th><th>Commit</th><th>Résultat</th><th>Cas</th><th>Durée</th><th>Date</th><th/></tr></thead><tbody>
          {campaigns.map((item) => <tr className={`click-row ${campaign.public_id === item.public_id ? "selected" : ""}`} onClick={() => openCampaign(item.public_id)} key={item.public_id}>
            <td><strong>{item.public_id}</strong></td><td><code>{item.commit_sha?.slice(0, 8) || "—"}</code></td><td><Badge tone={statusTone(item.status)}>{item.status.toUpperCase()}</Badge></td><td>{item.tests_passed}/{item.tests_total}</td><td>{formatDuration(item.duration_seconds)}</td><td>{formatDate(item.started_at)}</td><td><CaretRight size={15}/></td>
          </tr>)}
        </tbody></table></div>
      </section>
    </>}
  </div>;
}

function ShieldCheckIcon() {
  return <CheckCircle size={19}/>;
}
