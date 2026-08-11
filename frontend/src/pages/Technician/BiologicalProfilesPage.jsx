import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  Copy,
  FilePenLine,
  FlaskConical,
  LoaderCircle,
  Plus,
  Power,
  Save,
  Thermometer,
  Volume2,
  WandSparkles,
  Weight,
  Waves,
  Zap,
} from "lucide-react";

import {
  activateThresholdProfile,
  createThresholdProfile,
  deactivateThresholdProfile,
  getThresholdProfiles,
  updateThresholdProfile,
  updateThresholdProfileGovernance,
} from "../../api/thresholds";
import { publishBiologicalProfileActivated } from "../../features/biologicalState/profileActivationEvents";
import "./biologicalProfiles.css";

const DEFAULT_PROFILE = {
  name: "Profil biologique standard",
  version: "1.0.0",
  description: "Seuils de supervision biologique approuves pour les ruches selectionnees.",
  temp_normal_max: 35, temp_warning_max: 38, temp_degraded_max: 40,
  hum_normal_max: 70, hum_warning_max: 75, hum_degraded_max: 80,
  battery_normal_min: 3.8, battery_warning_min: 3.6, battery_degraded_min: 3.4,
  sound_normal_max: 70, sound_warning_max: 80, sound_degraded_max: 90,
  weight_normal_max: 1, weight_warning_max: 2, weight_degraded_max: 3,
};

const RECOMMENDED_THRESHOLDS = { ...DEFAULT_PROFILE };

const RANGE_METRICS = [
  {
    id: "temperature",
    keys: ["temp_normal_max", "temp_warning_max", "temp_degraded_max"],
    label: "Temperature",
    help: "Plus la temperature augmente, plus la severite augmente.",
    unit: "C",
    icon: Thermometer,
    direction: "high",
  },
  {
    id: "humidity",
    keys: ["hum_normal_max", "hum_warning_max", "hum_degraded_max"],
    label: "Humidite",
    help: "Plus l'humidite augmente, plus la severite augmente.",
    unit: "%",
    icon: Waves,
    direction: "high",
  },
  {
    id: "battery",
    keys: ["battery_normal_min", "battery_warning_min", "battery_degraded_min"],
    label: "Batterie",
    help: "La severite augmente lorsque la tension diminue.",
    unit: "V",
    icon: Zap,
    direction: "low",
  },
  {
    id: "sound",
    keys: ["sound_normal_max", "sound_warning_max", "sound_degraded_max"],
    label: "Niveau sonore",
    help: "Plus le niveau sonore augmente, plus la severite augmente.",
    unit: "dB",
    icon: Volume2,
    direction: "high",
  },
  {
    id: "weight",
    keys: ["weight_normal_max", "weight_warning_max", "weight_degraded_max"],
    label: "Perte de poids",
    help: "Variation negative cumulee sur la periode selectionnee.",
    unit: "kg",
    icon: Weight,
    direction: "high",
  },
];

function asNumber(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatValue(value) {
  const parsed = asNumber(value);
  return parsed === null ? "-" : String(parsed).replace(".", ",");
}

function rangeFor(profile, metric) {
  const defaults = metric.keys.map((key) => DEFAULT_PROFILE[key]);
  const values = metric.keys.map((key, index) => asNumber(profile[key]) ?? defaults[index]);
  if (metric.direction === "low") {
    const [normal, warning, degraded] = values;
    return {
      normal: Math.max(normal, warning, degraded),
      warning: Math.min(Math.max(warning, degraded), Math.max(normal, warning, degraded)),
      degraded: Math.min(normal, warning, degraded),
    };
  }
  return {
    normal: values[0],
    warning: Math.max(values[0], values[1]),
    degraded: Math.max(values[0], values[1], values[2]),
  };
}

function normalizedRangeUpdate(profile, metric, changedIndex, rawValue) {
  const current = metric.keys.map((key, index) => (
    asNumber(profile[key]) ?? DEFAULT_PROFILE[key] ?? index
  ));
  const nextValue = asNumber(rawValue);
  if (nextValue === null) return { [metric.keys[changedIndex]]: rawValue };

  current[changedIndex] = nextValue;
  if (metric.direction === "low") {
    if (changedIndex === 0) {
      current[1] = Math.min(current[1], current[0]);
      current[2] = Math.min(current[2], current[1]);
    } else if (changedIndex === 1) {
      current[0] = Math.max(current[0], current[1]);
      current[2] = Math.min(current[2], current[1]);
    } else {
      current[1] = Math.max(current[1], current[2]);
      current[0] = Math.max(current[0], current[1]);
    }
  } else if (changedIndex === 0) {
    current[1] = Math.max(current[1], current[0]);
    current[2] = Math.max(current[2], current[1]);
  } else if (changedIndex === 1) {
    current[0] = Math.min(current[0], current[1]);
    current[2] = Math.max(current[2], current[1]);
  } else {
    current[1] = Math.min(current[1], current[2]);
    current[0] = Math.min(current[0], current[1]);
  }

  return Object.fromEntries(metric.keys.map((key, index) => [key, current[index]]));
}

function toEditableProfile(profile) {
  if (!profile) {
    return { ...DEFAULT_PROFILE };
  }

  const populatedValues = Object.fromEntries(
    Object.entries(profile).filter(([, value]) => value !== null && value !== undefined),
  );

  return {
    ...DEFAULT_PROFILE,
    ...populatedValues,
    description: profile.description ?? "",
  };
}

function severityPreview(profile) {
  const temperature = rangeFor(profile, RANGE_METRICS[0]);
  const humidity = rangeFor(profile, RANGE_METRICS[1]);
  const battery = rangeFor(profile, RANGE_METRICS[2]);
  return [
    {
      tone: "normal",
      title: "NORMAL",
      copy: "Mesures dans les plages attendues.",
    },
    {
      tone: "warning",
      title: "WARNING",
      copy: `Temperature ${formatValue(temperature.normal)}-${formatValue(temperature.warning)} C ou humidite ${formatValue(humidity.normal)}-${formatValue(humidity.warning)} %.`,
    },
    {
      tone: "degraded",
      title: "DEGRADED",
      copy: `Batterie ${formatValue(battery.degraded)}-${formatValue(battery.warning)} V ou valeur dans une plage degradee.`,
    },
    {
      tone: "critical",
      title: "CRITICAL",
      copy: `Temperature >= ${formatValue(temperature.degraded)} C, humidite >= ${formatValue(humidity.degraded)} % ou batterie < ${formatValue(battery.degraded)} V.`,
    },
  ];
}

function decisionTableRows(profile) {
  return RANGE_METRICS.map((metric) => {
    const range = rangeFor(profile, metric);
    const unit = metric.unit;
    if (metric.direction === "low") {
      return {
        measure: metric.label, unit,
        normal: `>= ${formatValue(range.normal)}`,
        warning: range.warning === range.normal ? "Non produit" : `>= ${formatValue(range.warning)} et < ${formatValue(range.normal)}`,
        degraded: range.degraded === range.warning ? "Non produit" : `>= ${formatValue(range.degraded)} et < ${formatValue(range.warning)}`,
        critical: `< ${formatValue(range.degraded)}`,
      };
    }
    return {
      measure: metric.label, unit,
      normal: `< ${formatValue(range.normal)}`,
      warning: range.warning === range.normal ? "Non produit" : `>= ${formatValue(range.normal)} et < ${formatValue(range.warning)}`,
      degraded: range.degraded === range.warning ? "Non produit" : `>= ${formatValue(range.warning)} et < ${formatValue(range.degraded)}`,
      critical: `>= ${formatValue(range.degraded)}`,
    };
  });
}

function profilePayload(profile) {
  const ranges = Object.fromEntries(RANGE_METRICS.map((metric) => {
    const range = rangeFor(profile, metric);
    return metric.keys.map((key, index) => [key, [range.normal, range.warning, range.degraded][index]]);
  }).flat());
  return {
    name: profile.name.trim(),
    ...ranges,
    // Old API consumers still receive the representative historical values.
    temp_attention: ranges.temp_normal_max,
    temp_urgente: ranges.temp_degraded_max,
    hum_attention: ranges.hum_normal_max,
    hum_urgente: ranges.hum_degraded_max,
    battery_v: ranges.battery_degraded_min,
    sound_level: Math.round(ranges.sound_normal_max),
    weight_drop_kg: ranges.weight_normal_max,
  };
}

export default function BiologicalProfilesPage({ data, user }) {
  const apiculteurId = user?.apiculteur_id ?? user?.apiculteurId ?? 1;
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [draft, setDraft] = useState(DEFAULT_PROFILE);
  const [selectedHives, setSelectedHives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const hives = useMemo(() => {
    const registry = new Map();
    for (const twin of data?.twins ?? []) {
      const hiveId = Number(twin?.hive_id ?? twin?.id);
      if (!Number.isFinite(hiveId)) continue;
      registry.set(hiveId, {
        id: hiveId,
        name: twin?.hive_name ?? twin?.name ?? `Ruche-${hiveId}`,
        severity: twin?.severity ?? twin?.global_state ?? "NORMAL",
      });
    }
    return [...registry.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [data?.twins]);

  const selectedProfile = useMemo(
    () => profiles.find((profile) => profile.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId],
  );
  const liveDecisionRows = useMemo(() => decisionTableRows(draft), [draft]);

  const loadProfiles = async (preferId = null) => {
    setLoading(true);
    setError("");
    try {
      const response = await getThresholdProfiles(apiculteurId);
      setProfiles(response);
      const nextProfile = response.find((profile) => profile.id === preferId)
        ?? response.find((profile) => profile.is_active)
        ?? response[0]
        ?? null;
      setSelectedProfileId(nextProfile?.id ?? null);
      setDraft(toEditableProfile(nextProfile));
      setSelectedHives([]);
    } catch (requestError) {
      setError(requestError?.response?.data?.detail ?? "Impossible de charger les profils biologiques.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, [apiculteurId]);

  const selectProfile = (profile) => {
    setSelectedProfileId(profile.id);
    setDraft(toEditableProfile(profile));
    setSelectedHives([]);
    setNotice("");
    setError("");
  };

  const createProfileDraft = () => {
    setSelectedProfileId(null);
    setDraft({
      ...DEFAULT_PROFILE,
      name: `Profil biologique ${profiles.length + 1}`,
      version: "1.0.0",
    });
    setSelectedHives([]);
    setNotice("");
    setError("");
  };

  const updateDraft = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const updateRange = (metric, changedIndex, value) => {
    setDraft((current) => ({
      ...current,
      ...normalizedRangeUpdate(current, metric, changedIndex, value),
    }));
  };

  const applyRecommendedThresholds = () => {
    setDraft((current) => ({ ...current, ...RECOMMENDED_THRESHOLDS }));
    setNotice("Valeurs recommandees appliquees. Les plages sont calculees automatiquement.");
    setError("");
  };

  const saveProfile = async () => {
    if (!draft.name.trim()) {
      setError("Le profil doit avoir un nom.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = profilePayload(draft);
      const profile = selectedProfileId
        ? await updateThresholdProfile(selectedProfileId, payload)
        : await createThresholdProfile(apiculteurId, payload);
      const governed = await updateThresholdProfileGovernance(profile.id, {
        version: draft.version,
        description: draft.description,
      });
      await loadProfiles(governed.id);
      setNotice("Profil enregistre. La version et les seuils sont tracables.");
    } catch (requestError) {
      setError(requestError?.response?.data?.detail ?? "Le profil n'a pas pu etre enregistre.");
    } finally {
      setSaving(false);
    }
  };

  const activate = async () => {
    if (!selectedProfileId) {
      setError("Enregistrez le profil avant de l'activer.");
      return;
    }
    if (!selectedHives.length) {
      setError("Selectionnez au moins une ruche a laquelle appliquer ce profil.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await activateThresholdProfile(selectedProfileId, selectedHives);
      await loadProfiles(selectedProfileId);
      publishBiologicalProfileActivated({
        profileId: selectedProfileId,
        hiveIds: result.hive_ids || selectedHives,
        reclassifiedHives: result.reclassified_hives || [],
        at: Date.now(),
      });
      const reclassified = (result.reclassified_hives || []).filter(
        (item) => item.status === "reclassified",
      ).length;
      setNotice(
        `Profil actif sur ${result.assigned} ruche(s). ${reclassified} dernière(s) lecture(s) biologique(s) reclassée(s) immédiatement.`,
      );
    } catch (requestError) {
      setError(requestError?.response?.data?.detail ?? "L'activation du profil a echoue.");
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async () => {
    if (!selectedProfileId) return;
    setSaving(true);
    setError("");
    try {
      const result = await deactivateThresholdProfile(selectedProfileId);
      await loadProfiles(selectedProfileId);
      publishBiologicalProfileActivated({
        profileId: null,
        hiveIds: result.hive_ids || selectedHives,
        reclassifiedHives: result.reclassified_hives || [],
        at: Date.now(),
      });
      setNotice(`Profil desactive. ${result.removed} affectation(s) ont ete retirees et reclassées avec les seuils par défaut.`);
    } catch (requestError) {
      setError(requestError?.response?.data?.detail ?? "La desactivation du profil a echoue.");
    } finally {
      setSaving(false);
    }
  };

  const toggleHive = (hiveId) => {
    setSelectedHives((current) => current.includes(hiveId)
      ? current.filter((id) => id !== hiveId)
      : [...current, hiveId]);
  };

  return (
    <section className="biological-profiles-page">
      <header className="profile-page-header">
        <div>
          <span className="profile-eyebrow">GOUVERNANCE BIOLOGIQUE</span>
          <h1>Profils de seuils</h1>
          <p>
            Le superviseur publie une version de seuils, puis l'applique aux ruches
            concernees. Les resultats restent calcules par les regles I-BEE.
          </p>
        </div>
        <button className="profile-primary-button" type="button" onClick={createProfileDraft}>
          <Plus size={18} /> Nouveau profil
        </button>
      </header>

      {(notice || error) && (
        <div className={`profile-notice ${error ? "is-error" : ""}`} role="status">
          {error ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
          <span>{error || notice}</span>
        </div>
      )}

      <div className="profile-governance-layout">
        <aside className="profile-list-panel">
          <div className="profile-panel-heading">
            <div>
              <span>CATALOGUE</span>
              <h2>Profils publies</h2>
            </div>
            <FlaskConical size={20} />
          </div>

          {loading ? (
            <div className="profile-loading"><LoaderCircle size={20} /> Chargement des profils</div>
          ) : profiles.length ? (
            <div className="profile-list">
              {profiles.map((profile) => (
                <button
                  className={`profile-list-item ${profile.id === selectedProfileId ? "selected" : ""}`}
                  type="button"
                  key={profile.id}
                  onClick={() => selectProfile(profile)}
                >
                  <span className={`profile-state-dot ${profile.is_active ? "active" : ""}`} />
                  <span className="profile-list-copy">
                    <strong>{profile.name}</strong>
                    <small>v{profile.version} · {profile.assigned_hive_count} ruche(s)</small>
                  </span>
                  {profile.is_active && <span className="profile-active-label">ACTIF</span>}
                </button>
              ))}
            </div>
          ) : (
            <div className="profile-empty-state">
              <FlaskConical size={26} />
              <strong>Aucun profil publie</strong>
              <span>Commencez par definir un jeu de seuils de mesure.</span>
            </div>
          )}
        </aside>

        <div className="profile-editor-panel">
          <div className="profile-editor-heading">
            <div>
              <span>EDITEUR VERSIONNE</span>
              <h2>{selectedProfile ? "Modifier le profil" : "Nouveau profil"}</h2>
            </div>
            {selectedProfile?.is_active && <span className="profile-status-pill">Profil actif</span>}
          </div>

          <div className="profile-identity-grid">
            <label>
              <span>Nom du profil</span>
              <input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} />
            </label>
            <label>
              <span>Version</span>
              <input value={draft.version} onChange={(event) => updateDraft("version", event.target.value)} placeholder="1.0.0" />
            </label>
            <label className="profile-wide-field">
              <span>Note de version</span>
              <textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} rows="2" />
            </label>
          </div>

          <section className="profile-range-section" aria-label="Plages biologiques configurees">
            <div className="profile-range-intro">
              <div>
                <span>PARAMETRAGE DES PLAGES</span>
                <h3>Quatre niveaux, trois bornes</h3>
                <p>Chaque borne termine un niveau et ouvre le suivant. Les limites voisines sont ajustees pour rester coherentes.</p>
              </div>
              <button className="profile-recommend-button" type="button" onClick={applyRecommendedThresholds}>
                <WandSparkles size={16} /> Valeurs recommandees
              </button>
            </div>

            <div className="range-builder-grid">
              {RANGE_METRICS.map((field) => {
                const Icon = field.icon;
                const row = liveDecisionRows.find((item) => item.measure === field.label);
                const labels = field.direction === "low"
                  ? ["Minimum NORMAL", "Minimum WARNING", "Minimum DEGRADED"]
                  : ["Maximum NORMAL", "Maximum WARNING", "Maximum DEGRADED"];
                return (
                  <section className="range-builder-card" key={field.id}>
                    <div className="range-builder-heading">
                      <span className="threshold-icon"><Icon size={18} /></span>
                      <div>
                        <strong>{field.label}</strong>
                        <small>{field.help}</small>
                      </div>
                    </div>
                    <div className="range-builder-inputs">
                      {field.keys.map((key, index) => (
                        <label key={key}>
                          <span>{labels[index]}</span>
                          <span className="threshold-input-wrap">
                            <input
                              step="0.1"
                              type="number"
                              value={draft[key] ?? ""}
                              onChange={(event) => updateRange(field, index, event.target.value)}
                            />
                            <em>{field.unit}</em>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="calculated-range-list">
                      {row && (
                        <>
                          <span className="range-normal"><b>NORMAL</b><small>{row.normal} {field.unit}</small></span>
                          <span className="range-warning"><b>WARNING</b><small>{row.warning} {field.unit}</small></span>
                          <span className="range-degraded"><b>DEGRADED</b><small>{row.degraded} {field.unit}</small></span>
                          <span className="range-critical"><b>CRITICAL</b><small>{row.critical} {field.unit}</small></span>
                        </>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>

          <section className="decision-table-section" aria-label="Tableau des resultats produits">
            <div className="decision-table-heading">
              <div>
                <span>APERCU EN TEMPS REEL</span>
                <h3>Tableau des plages produites</h3>
              </div>
              <span className="decision-table-live"><span /> Recalcule a chaque modification</span>
            </div>
            <div className="decision-table-scroll">
              <table className="decision-table">
                <thead>
                  <tr>
                    <th>Mesure</th>
                    <th className="decision-normal">NORMAL</th>
                    <th className="decision-warning">WARNING</th>
                    <th className="decision-degraded">DEGRADED</th>
                    <th className="decision-critical">CRITICAL</th>
                  </tr>
                </thead>
                <tbody>
                  {liveDecisionRows.map((row) => (
                    <tr key={row.measure}>
                      <th>{row.measure}<small>{row.unit}</small></th>
                      <td>{row.normal}</td>
                      <td>{row.warning}</td>
                      <td>{row.degraded}</td>
                      <td>{row.critical}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="decision-table-footnote">
              Une plage peut etre volontairement desactivee en donnant la meme borne a deux niveaux consecutifs.
            </p>
          </section>

          <div className="profile-editor-actions">
            <button className="profile-secondary-button" type="button" onClick={saveProfile} disabled={saving}>
              <Save size={17} /> {saving ? "Enregistrement..." : "Enregistrer la version"}
            </button>
            {selectedProfileId && selectedProfile?.is_active && (
              <button className="profile-danger-button" type="button" onClick={deactivate} disabled={saving}>
                <Power size={17} /> Desactiver
              </button>
            )}
          </div>
        </div>

        <aside className="profile-preview-panel">
          <div className="profile-panel-heading">
            <div>
              <span>LECTURE DES REGLES</span>
              <h2>Niveaux produits</h2>
            </div>
            <FilePenLine size={20} />
          </div>
          <p className="profile-preview-intro">
            Les seuils determinent une severite de mesure. Ils ne constituent pas un diagnostic apicole.
          </p>
          <div className="severity-preview-list">
            {severityPreview(draft).map((rule) => (
              <div className={`severity-preview ${rule.tone}`} key={rule.title}>
                <strong>{rule.title}</strong>
                <span>{rule.copy}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <section className="profile-assignment-panel">
        <div className="profile-assignment-header">
          <div>
            <span>DEPLOIEMENT CONTROLE</span>
            <h2>Activer ce profil sur les ruches</h2>
            <p>Une activation applique cette version aux seuils effectifs des ruches selectionnees.</p>
          </div>
          <button className="profile-primary-button" type="button" onClick={activate} disabled={saving || !selectedProfileId}>
            <Power size={18} /> Activer le profil
          </button>
        </div>

        <div className="hive-assignment-list">
          {hives.length ? hives.map((hive) => (
            <label className={`hive-assignment ${selectedHives.includes(hive.id) ? "selected" : ""}`} key={hive.id}>
              <input
                type="checkbox"
                checked={selectedHives.includes(hive.id)}
                onChange={() => toggleHive(hive.id)}
              />
              <span className={`hive-severity-marker ${String(hive.severity).toLowerCase()}`} />
              <span>
                <strong>{hive.name}</strong>
                <small>Etat actuel : {hive.severity}</small>
              </span>
              <Copy size={16} />
            </label>
          )) : (
            <div className="profile-empty-state profile-assignment-empty">
              <CubePlaceholder />
              <strong>Aucune ruche projetee</strong>
              <span>Les ruches apparaitront ici des qu'elles seront disponibles dans la supervision.</span>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}

function CubePlaceholder() {
  return <FlaskConical size={26} />;
}
