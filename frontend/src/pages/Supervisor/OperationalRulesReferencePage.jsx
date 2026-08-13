import { useMemo, useState } from "react";
import { BookOpenCheck, CheckCircle2, CircleAlert, GitBranch, ShieldCheck } from "lucide-react";
import "./operationalRulesReference.css";

const tables = [
  {
    id: "energy",
    title: "Table décisionnelle — Alimentation",
    subtitle: "Évalue l’alimentation principale et la source de secours.",
    inputs: ["Alimentation principale", "Alimentation de secours"],
    rows: [
      ["Présente", "Disponible", "Alimentation principale avec secours", "NORMAL"],
      ["Présente", "Indisponible", "Alimentation principale sans secours", "DEGRADED"],
      ["Absente", "Disponible", "Alimentation sur secours", "WARNING"],
      ["Absente", "Indisponible", "Aucune alimentation", "CRITICAL"],
      ["Signal non admissible", "Signal non admissible", "État alimentation inconnu", "DEGRADED"],
    ],
  },
  {
    id: "position",
    title: "Table décisionnelle — Position",
    subtitle: "Évalue la position de référence et le respect de la zone autorisée.",
    inputs: ["À la position de référence", "Dans la zone autorisée"],
    rows: [
      ["Oui", "Oui", "À la position de référence", "NORMAL"],
      ["Non", "Oui", "Déplacement dans la zone autorisée", "WARNING"],
      ["Non", "Non", "Hors zone autorisée", "CRITICAL"],
      ["Oui", "Non", "Position incohérente", "WARNING"],
      ["Signal non admissible", "Signal non admissible", "Position inconnue", "CRITICAL"],
    ],
  },
  {
    id: "lid",
    title: "Table décisionnelle — Couvercle",
    subtitle: "Évalue la fermeture du couvercle et, s’il est ouvert, sa durée.",
    inputs: ["Couvercle fermé", "Durée d’ouverture"],
    rows: [
      ["Oui", "—", "Fermé normalement", "NORMAL"],
      ["Non", "Non disponible", "Ouverture de durée inconnue", "WARNING"],
      ["Non", "Moins de 2 min", "Ouvert récemment", "WARNING"],
      ["Non", "De 2 à 10 min", "Ouvert de façon prolongée", "WARNING"],
      ["Non", "Plus de 10 min", "Ouvert critique", "CRITICAL"],
      ["Signal non admissible", "—", "État couvercle inconnu", "WARNING"],
    ],
  },
];

const finalRows = [
  ["Au moins un état CRITICAL", "CRITICAL", "Les raisons des états critiques sont retenues"],
  ["Sinon, au moins un état WARNING", "WARNING", "Les raisons des états warning sont retenues"],
  ["Sinon, au moins un état DEGRADED", "DEGRADED", "Les raisons des états dégradés sont retenues"],
  ["Tous les états NORMAL", "NORMAL", "Aucune raison d’alerte"],
];

const severityMeta = {
  NORMAL: ["normal", "Normal"],
  DEGRADED: ["degraded", "Dégradé"],
  WARNING: ["warning", "À surveiller"],
  CRITICAL: ["critical", "Critique"],
};

function Severity({ value }) {
  const [tone, label] = severityMeta[value] || ["neutral", value];
  return <span className={`orr-severity orr-severity--${tone}`}>{label}</span>;
}

function DecisionTable({ table }) {
  return <section className="orr-table-card">
    <header><div><span className="orr-eyebrow">TABLE DE DÉCISION</span><h2>{table.title}</h2><p>{table.subtitle}</p></div><span>{table.rows.length} cas</span></header>
    <div className="orr-table-wrap"><table>
      <thead><tr><th>{table.inputs[0]}</th><th>{table.inputs[1]}</th><th>État produit</th><th>Sévérité</th></tr></thead>
      <tbody>{table.rows.map((row) => <tr key={row.join("-")}><td>{row[0]}</td><td>{row[1]}</td><td><strong>{row[2]}</strong></td><td><Severity value={row[3]} /></td></tr>)}</tbody>
    </table></div>
  </section>;
}

export default function OperationalRulesReferencePage() {
  const [activeTable, setActiveTable] = useState("energy");
  const selected = useMemo(() => tables.find((table) => table.id === activeTable) || tables[0], [activeTable]);

  return <>
    <header className="orr-page-header">
      <div><span className="orr-eyebrow">SUPERVISION OPÉRATIONNELLE · DOCUMENTATION</span><h1>Référentiel des règles opérationnelles</h1><p>Tables de décision appliquées aux états des capteurs et règle finale d’agrégation.</p></div>
      <div className="orr-readonly"><ShieldCheck size={16} />Référence en lecture seule</div>
    </header>

    <section className="orr-overview">
      <article><span><BookOpenCheck size={19} /></span><div><small>TABLES LOCALES</small><b>3 domaines opérationnels</b><p>Alimentation, position et couvercle sont évalués indépendamment.</p></div></article>
      <article><span><GitBranch size={19} /></span><div><small>AGRÉGATION FINALE</small><b>Priorité par sévérité</b><p>L’état le plus sévère devient la décision finale du Twin.</p></div></article>
      <article><span><CheckCircle2 size={19} /></span><div><small>VERSION DE RÉFÉRENCE</small><b>operational-policy-v1</b><p>Documentation alignée sur le service de décision opérationnelle.</p></div></article>
    </section>

    <section className="orr-reference-layout">
      <aside className="orr-index">
        <span className="orr-eyebrow">SOMMAIRE</span>
        <h2>Tables disponibles</h2>
        {tables.map((table, index) => <button type="button" key={table.id} className={activeTable === table.id ? "is-active" : ""} onClick={() => setActiveTable(table.id)}><span>{index + 1}</span><div><b>{table.title.replace("Table décisionnelle — ", "")}</b><small>{table.inputs.join(" · ")}</small></div></button>)}
        <a href="#regle-finale"><span>4</span><div><b>Décision finale</b><small>Agrégation des sévérités</small></div></a>
      </aside>

      <div className="orr-content">
        <DecisionTable table={selected} />
        <section className="orr-method-note"><CircleAlert size={17} /><p>Si un signal requis n’est pas admissible, la table produit l’état « inconnu » prévu par la politique. Aucun seuil ni règle n’est modifiable depuis ce référentiel.</p></section>
      </div>
    </section>

    <section className="orr-final-table" id="regle-finale">
      <header><div><span className="orr-eyebrow">TABLE D’AGRÉGATION</span><h2>Décision opérationnelle finale</h2><p>La sévérité maximale des trois décisions locales détermine l’état final projeté dans le Twin.</p></div><span className="orr-final-icon"><GitBranch size={21} /></span></header>
      <div className="orr-table-wrap"><table>
        <thead><tr><th>Condition sur les états locaux</th><th>Décision finale</th><th>Justification retenue</th></tr></thead>
        <tbody>{finalRows.map((row) => <tr key={row[1]}><td>{row[0]}</td><td><Severity value={row[1]} /></td><td>{row[2]}</td></tr>)}</tbody>
      </table></div>
      <footer><ShieldCheck size={15} /><span>Référentiel documentaire : il décrit la politique active sans donner accès à son édition.</span></footer>
    </section>
  </>;
}
