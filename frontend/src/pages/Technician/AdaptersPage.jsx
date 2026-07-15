import { ArrowRight, BracketsCurly, Code, Info } from "./phosphorShim";
import { adapterRegistry } from "./adapterRegistry";
import { Badge, PageHeader } from "./components/UI";

export default function AdaptersPage({ openMapping }) {
  return <><PageHeader eyebrow="PILIER 1 — DÉCOUPLAGE" title="Registre des adapters d'entrée" subtitle="Des implémentations Python contrôlées qui normalisent des contrats externes vers MeasurementCommand." actions={<button type="button" className="btn primary" onClick={() => openMapping?.("chirpstack")}><Code/> Consulter les mappings</button>}/>
    <div className="adapter-flow"><span>Formats externes</span><ArrowRight/><strong>Adapters d'entrée</strong><ArrowRight/><span>MeasurementCommand</span><ArrowRight/><span>Cœur métier</span></div>
    <div className="adapter-grid adapter-register-grid">{adapterRegistry.map((adapter, index) => <button type="button" className="adapter-card" onClick={() => openMapping?.(adapter.id)} key={adapter.id}><div className="adapter-card-head"><span className={`adapter-icon a${index}`}><BracketsCurly/></span><Badge>IMPLÉMENTÉ</Badge></div><h3>{adapter.name}</h3><p>{adapter.sourceLabel}</p><div className="adapter-meta"><span><small>SORTIE</small><b>MeasurementCommand v1</b></span><span><small>CONTRAT SOURCE</small><b>{adapter.contract}</b></span></div><div className="card-link">Consulter le mapping <ArrowRight/></div></button>)}</div>
    <section className="panel architecture-note"><Info/><div><strong>Adapter = code versionné et testé</strong><p>Une classe Python porte le contrat, le mapping et ses tests. L'interface permet d'inspecter la compatibilité, pas de créer un adapter non contrôlé.</p></div></section>
  </>;
}
