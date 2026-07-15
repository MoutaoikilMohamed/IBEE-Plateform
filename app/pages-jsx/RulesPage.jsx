import { CaretRight, ListChecks, ShieldCheck } from "@phosphor-icons/react";
import { validationRules } from "./data";
import { Badge, PageHeader } from "./components/UI";

export default function RulesPage() {
  return <><PageHeader eyebrow="VALIDATION MÉTIER" title="Catalogue des règles" subtitle="Définissez les limites qui protègent la qualité du jumeau numérique." actions={<button className="btn primary"><ListChecks/> Nouvelle règle</button>}/><section className="panel"><div className="panel-head"><div><span className="section-kicker">RÈGLES ACTIVES</span><span className="muted-count">6 règles</span></div><div className="filters"><button className="filter active">Toutes</button><button className="filter">Physiques</button><button className="filter">Structurelles</button></div></div><table><thead><tr><th>Règle</th><th>Champ concerné</th><th>Condition</th><th>Sévérité</th><th>État</th><th/></tr></thead><tbody>{validationRules.map((r,i)=><tr key={r[0]}><td><div className="rule-name"><span className={i>2?"warning":""}><ShieldCheck/></span><strong>{r[0]}</strong></div></td><td><code>{r[1]}</code></td><td>{r[2]}</td><td><Badge tone={r[3] === "Bloquante" ? "bad" : "warn"}>{r[3]}</Badge></td><td><label className="switch"><input type="checkbox" defaultChecked/><i/><span>{r[4]}</span></label></td><td><CaretRight/></td></tr>)}</tbody></table></section></>;
}
