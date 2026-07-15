import { useMemo, useState } from "react";
import {
  CaretRight,
  CheckCircle,
  Clock,
  Info,
  ShieldCheck,
  Thermometer,
  WarningCircle,
} from "./phosphorShim";
import { Badge, PageHeader } from "./components/UI";

const familyLabels = {
  quality: "Qualité",
  physical: "Physique",
  temporal: "Temporelle",
};

const severityLabels = {
  error: "Bloquante",
  warning: "Avertissement",
  info: "Information",
};

const filters = [
  ["all", "Toutes"],
  ["quality", "Qualité"],
  ["physical", "Physiques"],
  ["temporal", "Temporelles"],
];
const emptyRules = [];

function RuleFamilyIcon({ family, size = 18 }) {
  if (family === "physical") return <Thermometer size={size}/>;
  if (family === "temporal") return <Clock size={size}/>;
  return <ShieldCheck size={size}/>;
}

function severityTone(severity) {
  if (severity === "error") return "bad";
  if (severity === "warning") return "warn";
  return "neutral";
}

function formatParameter(name, value) {
  const labels = {
    max_age_seconds: "Âge maximal",
    max_future_skew_seconds: "Tolérance future",
    minimum: "Minimum",
    maximum: "Maximum",
    maximum_delta: "Delta maximal",
  };
  return [labels[name] || name, value];
}

export default function RulesPage({ data }) {
  const catalog = data?.ruleCatalog;
  const rules = catalog?.rules || emptyRules;
  const [family, setFamily] = useState("all");
  const [selectedCode, setSelectedCode] = useState(null);

  const visibleRules = useMemo(
    () => rules.filter((rule) => family === "all" || rule.family === family),
    [family, rules],
  );
  const selectedRule = visibleRules.find((rule) => rule.code === selectedCode)
    || visibleRules[0]
    || null;
  const ruleset = catalog?.ruleset;

  const selectRule = (code) => setSelectedCode(code);
  const onRuleKeyDown = (event, code) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectRule(code);
    }
  };

  return <>
    <PageHeader
      eyebrow={`VALIDATION ENGINE${ruleset ? ` · ${ruleset.version.toUpperCase()}` : ""}`}
      title="Registre des règles de validation"
      subtitle="Les algorithmes restent dans le code ; leurs paramètres actifs sont versionnés, contrôlés et tracés avec chaque décision."
    />

    {ruleset && <section className="ruleset-summary" aria-label="Ruleset actif">
      <div className="ruleset-status-icon"><ShieldCheck size={22}/></div>
      <div className="ruleset-identity">
        <small>RULESET ACTIF</small>
        <strong>{ruleset.version}</strong>
        <code title={ruleset.checksum}>sha256:{ruleset.checksum.slice(0, 12)}</code>
      </div>
      <div className="ruleset-stat"><small>Règles actives</small><strong>{ruleset.active_rules}</strong></div>
      <div className="ruleset-stat"><small>Désactivées</small><strong>{ruleset.disabled_rules}</strong></div>
      <div className="ruleset-stat"><small>Preuves observées</small><strong>{rules.reduce((sum, rule) => sum + rule.statistics.executions, 0)}</strong><span>{ruleset.period_hours} dernières heures</span></div>
      <div className="ruleset-policy">
        <small>POLITIQUE DE DÉCISION</small>
        <span><Badge tone="bad">ERROR</Badge> REJECTED</span>
        <span><Badge tone="warn">WARNING</Badge> SUSPICIOUS</span>
      </div>
    </section>}

    <section className="panel rules-catalog">
      <div className="panel-head">
        <div>
          <span className="section-kicker">RÈGLES DÉTERMINISTES</span>
          <span className="muted-count">{visibleRules.length} sur {rules.length}</span>
        </div>
        <div className="filters" role="group" aria-label="Filtrer les règles">
          {filters.map(([value, label]) => <button
            className={`filter ${family === value ? "active" : ""}`}
            key={value}
            onClick={() => setFamily(value)}
          >{label}</button>)}
        </div>
      </div>

      {!catalog && <div className="rules-empty">
        <WarningCircle size={28}/>
        <strong>Catalogue indisponible</strong>
        <span>Le backend ne fournit pas encore le ruleset actif.</span>
      </div>}

      {catalog && <div className="table-wrap">
        <table className="rules-table">
          <thead><tr>
            <th>Règle</th><th>Champs</th><th>Condition effective</th><th>Sévérité</th>
            <th>Famille</th><th>Violations</th><th>État</th><th/>
          </tr></thead>
          <tbody>{visibleRules.map((rule) => <tr
            className={`click-row ${selectedRule?.code === rule.code ? "selected" : ""}`}
            key={rule.code}
            tabIndex={0}
            aria-selected={selectedRule?.code === rule.code}
            onClick={() => selectRule(rule.code)}
            onKeyDown={(event) => onRuleKeyDown(event, rule.code)}
          >
            <td><div className="rule-name">
              <span className={`rule-family-icon ${rule.family}`}><RuleFamilyIcon family={rule.family}/></span>
              <span><strong>{rule.name}</strong><small>{rule.code}</small></span>
            </div></td>
            <td><div className="rule-fields">{rule.fields.map((field) => <code key={field}>{field}</code>)}</div></td>
            <td className="rule-condition">{rule.condition}</td>
            <td><Badge tone={severityTone(rule.severity)}>{severityLabels[rule.severity]}</Badge></td>
            <td><Badge tone="neutral">{familyLabels[rule.family]}</Badge></td>
            <td><span className="rule-observations"><strong>{rule.statistics.violations}</strong><small> / {rule.statistics.executions}</small></span></td>
            <td><Badge tone={rule.enabled ? "good" : "neutral"}>{rule.enabled ? "ACTIVE" : "DÉSACTIVÉE"}</Badge></td>
            <td><CaretRight size={16}/></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>

    {selectedRule && <section className="panel rule-inspector">
      <div className="rule-inspector-head">
        <div className={`rule-inspector-icon ${selectedRule.family}`}>
          <RuleFamilyIcon family={selectedRule.family} size={22}/>
        </div>
        <div>
          <span className="section-kicker">DÉFINITION CONTRÔLÉE PAR LE CODE</span>
          <h2>{selectedRule.name}</h2>
          <code>{selectedRule.code}</code>
        </div>
        <Badge tone={selectedRule.enabled ? "good" : "neutral"}>{selectedRule.enabled ? "ACTIVE" : "DÉSACTIVÉE"}</Badge>
      </div>

      <div className="rule-inspector-grid">
        <div className="rule-proof-block rule-proof-wide">
          <small>CONDITION EFFECTIVE</small>
          <strong>{selectedRule.condition}</strong>
          <span>{selectedRule.applicable_when}</span>
        </div>
        <div className="rule-proof-block">
          <small>JUSTIFICATION</small>
          <p>{selectedRule.justification}</p>
        </div>
        <div className="rule-proof-block">
          <small>EFFET D'UNE VIOLATION</small>
          <p>{selectedRule.violation_effect}</p>
        </div>
        <div className="rule-proof-block">
          <small>PARAMÈTRES DU SNAPSHOT</small>
          <div className="rule-parameters">{Object.entries(selectedRule.parameters).length > 0
            ? Object.entries(selectedRule.parameters).map(([name, value]) => {
              const [label, formattedValue] = formatParameter(name, value);
              return <span key={name}><em>{label}</em><b>{formattedValue}</b></span>;
            })
            : <span><em>Aucun paramètre variable</em><b>Algorithme fixe</b></span>}
          </div>
        </div>
        <div className="rule-proof-block">
          <small>TRAÇABILITÉ</small>
          <div className="rule-trace-stats">
            <span><b>{selectedRule.statistics.executions}</b> exécutions</span>
            <span><b>{selectedRule.statistics.violations}</b> violations</span>
            <span><b>{selectedRule.statistics.suspicious_decisions}</b> suspicious</span>
            <span><b>{selectedRule.statistics.rejected_decisions}</b> rejected</span>
          </div>
          <code>{selectedRule.source_file}</code>
        </div>
      </div>

      <div className="rule-tests">
        <div className="panel-head"><span className="section-kicker">CAS LIMITES DOCUMENTÉS</span></div>
        <div className="rule-test-list">{selectedRule.tests.map((test) => <div key={`${test.label}-${test.input}`}>
          {test.expected === "VIOLATION" ? <WarningCircle size={16}/> : test.expected === "NOT_APPLICABLE" ? <Info size={16}/> : <CheckCircle size={16}/>}
          <span><strong>{test.label}</strong><code>{test.input}</code></span>
          <Badge tone={test.expected === "VIOLATION" ? "bad" : test.expected === "NOT_APPLICABLE" ? "neutral" : "good"}>{test.expected}</Badge>
        </div>)}</div>
      </div>
    </section>}
  </>;
}
