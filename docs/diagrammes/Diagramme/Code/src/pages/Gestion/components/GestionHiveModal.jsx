import { useEffect, useState } from 'react';
import { X, MapPin, Hash, ToggleLeft, ToggleRight, Trash2, Plus, Droplets, Thermometer, Volume2 } from 'lucide-react';

/* ─── Reusable toggle switch ─────────────────────────────────────────────── */
const Toggle = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`
      relative inline-flex h-7 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent
      transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400
      ${checked ? 'bg-amber-400' : 'bg-gray-200'}
      ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
    `}
  >
    <span
      className={`
        pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-md
        transform transition duration-200 ease-in-out
        ${checked ? 'translate-x-5' : 'translate-x-0'}
      `}
    />
  </button>
);

/* ─── Labelled input ─────────────────────────────────────────────────────── */
const Field = ({ icon: Icon, label, placeholder, value, onChange }) => (
  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
      {label}
    </label>
    <div className="relative">
      {Icon && (
        <Icon
          size={15}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
      )}
      <input
        className={`
          w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 text-sm text-gray-800
          placeholder:text-gray-400 outline-none
          focus:border-amber-400 focus:ring-2 focus:ring-amber-100 transition
          ${Icon ? 'pl-9 pr-3' : 'px-3'}
        `}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  </div>
);

/* ─── Backdrop ───────────────────────────────────────────────────────────── */
const Backdrop = ({ onClose, children }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
    onClick={onClose}
  >
    <div onClick={(e) => e.stopPropagation()}>{children}</div>
  </div>
);

/* ─── Modal shell ────────────────────────────────────────────────────────── */
const ModalShell = ({ onClose, children, wide = false }) => (
  <div className={`relative max-w-full rounded-2xl bg-white shadow-2xl overflow-hidden ${wide ? 'w-[920px]' : 'w-[440px]'}`}>
    <button
      onClick={onClose}
      className="absolute top-4 right-4 p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
    >
      <X size={16} />
    </button>
    {children}
  </div>
);

const SmallParamInput = ({ placeholder, unit, value, onChange }) => (
  <div className="relative">
    <input
      type="number"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="h-9 w-full rounded-xl border border-gray-100 bg-white px-3 pr-9 text-xs text-gray-700 outline-none placeholder:text-gray-300 focus:border-amber-300"
    />
    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-gray-300">{unit}</span>
  </div>
);

const ParamStateBox = ({ title, unit, values, onChange }) => (
  <div className="rounded-sm bg-gray-50 px-4 py-3">
    <p className="mb-3 text-center text-[11px] font-bold text-gray-800">{title}</p>
    <div className="grid grid-cols-2 gap-14">
      <SmallParamInput
        placeholder="Min:"
        unit={unit}
        value={values.min}
        onChange={(value) => onChange('min', value)}
      />
      <SmallParamInput
        placeholder="Max:"
        unit={unit}
        value={values.max}
        onChange={(value) => onChange('max', value)}
      />
    </div>
  </div>
);

const ParamSection = ({ label, icon: Icon, unit, config, onChange }) => (
  <section>
    <div className="mb-4 flex h-8 items-center gap-2 bg-gray-100 px-3">
      <span className="text-sm font-bold text-gray-900">{label}</span>
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
        <Icon className="h-3.5 w-3.5 text-amber-500" />
      </span>
    </div>
    <div className="grid grid-cols-2 gap-16 px-3">
      <ParamStateBox
        title="Ouverture"
        unit={unit}
        values={config.open}
        onChange={(field, value) => onChange('open', field, value)}
      />
      <ParamStateBox
        title="Fermeture"
        unit={unit}
        values={config.close}
        onChange={(field, value) => onChange('close', field, value)}
      />
    </div>
  </section>
);

const toNumberOrNull = (value) => {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/* ─── Section header stripe ──────────────────────────────────────────────── */
const ModalHeader = ({ color = 'amber', icon: Icon, title, subtitle }) => {
  const colors = {
    amber: 'bg-amber-50 border-amber-100 text-amber-600',
    red:   'bg-red-50   border-red-100   text-red-500',
  };
  return (
    <div className={`px-6 pt-6 pb-4 border-b ${colors[color]}`}>
      <div className="flex items-center gap-3">
        {Icon && (
          <span className={`p-2 rounded-xl ${color === 'amber' ? 'bg-amber-100' : 'bg-red-100'}`}>
            <Icon size={18} />
          </span>
        )}
        <div>
          <h2 className="font-semibold text-gray-800 text-base">{title}</h2>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
};

/* ════════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ════════════════════════════════════════════════════════════════════════════ */
const GestionHiveModal = ({
  modal,
  onClose,
  onCreate,
  onToggle,
  onUpdate,
  onDelete,
  creating,
  updating,
  deleting,
}) => {
  if (!modal) return null;
  const { type, hive } = modal;

  const [name, setName]           = useState('');
  const [location, setLocation]   = useState('');
  const [enabled, setEnabled]     = useState(true);
  const [params, setParams]       = useState({
    temp: {
      open: { min: '', max: '' },
      close: { min: '', max: '' },
    },
    humidity: {
      open: { min: '', max: '' },
      close: { min: '', max: '' },
    },
    sound: {
      open: { min: '', max: '' },
      close: { min: '', max: '' },
    },
  });

  useEffect(() => {
    if (type === 'settings' && hive) {
      setName(hive.name ?? '');
      setLocation(hive.location_name ?? '');
      setEnabled(Boolean(hive.is_active));
    }
    if (type === 'create') {
      setName('');
      setLocation('');
      setParams({
        temp: {
          open: { min: '', max: '' },
          close: { min: '', max: '' },
        },
        humidity: {
          open: { min: '', max: '' },
          close: { min: '', max: '' },
        },
        sound: {
          open: { min: '', max: '' },
          close: { min: '', max: '' },
        },
      });
    }
  }, [type, hive]);

  if (!type) return null;

  /* ── helpers ── */
  const handleToggleChange = (value) => {
    setEnabled(value);          // just update local state, no API call
  };

  const handleSaveSettings = () => {
    onUpdate(hive, {
      name,
      location_name : location,
      is_active     : enabled,   // always include it
    });
  };

  const updateParam = (metric, state, field, value) => {
    setParams((current) => ({
      ...current,
      [metric]: {
        ...current[metric],
        [state]: {
          ...current[metric][state],
          [field]: value,
        },
      },
    }));
  };

  const handleCreate = () => {
    const thresholds = {};
    const tempAttention = toNumberOrNull(params.temp.open.max);
    const tempUrgente = toNumberOrNull(params.temp.close.max);
    const humAttention = toNumberOrNull(params.humidity.open.max);
    const humUrgente = toNumberOrNull(params.humidity.close.max);
    const soundLevel = toNumberOrNull(params.sound.close.max ?? params.sound.open.max);

    if (tempAttention != null) thresholds.temp_attention = tempAttention;
    if (tempUrgente != null) thresholds.temp_urgente = tempUrgente;
    if (humAttention != null) thresholds.hum_attention = humAttention;
    if (humUrgente != null) thresholds.hum_urgente = humUrgente;
    if (soundLevel != null) thresholds.sound_level = soundLevel;

    onCreate({
      name,
      location_name: location || null,
      thresholds,
    });
  };

  /* ── CREATE ─────────────────────────────────────────────────────────────── */
  if (type === 'create') return (
    <Backdrop onClose={onClose}>
      <ModalShell onClose={onClose} wide>
        <div className="border-b border-gray-100 px-16 py-7">
          <div className="flex items-center gap-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-500">
              <Plus className="h-5 w-5" />
            </span>
            <h2 className="text-2xl font-bold text-gray-900">Ajouter une nouvelle ruche</h2>
          </div>
        </div>

        <div className="max-h-[78vh] overflow-y-auto px-16 py-8">
          <div className="max-w-[580px]">
            <label className="mb-4 block text-lg font-bold text-gray-900">Nom de ruche / ID</label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex : ruche-01"
              className="h-10 w-full rounded-2xl border border-gray-100 bg-white px-7 text-sm text-gray-700 outline-none placeholder:text-gray-200 focus:border-amber-300"
            />
          </div>

          <div className="my-8 h-px bg-gray-100" />

          <h3 className="mb-5 text-lg font-bold text-gray-900">Paramètres</h3>
          <div className="space-y-8">
            <ParamSection
              label="TEMP"
              icon={Thermometer}
              unit="°C"
              config={params.temp}
              onChange={(state, field, value) => updateParam('temp', state, field, value)}
            />
            <ParamSection
              label="HUMIDITÉ"
              icon={Droplets}
              unit="%"
              config={params.humidity}
              onChange={(state, field, value) => updateParam('humidity', state, field, value)}
            />
            <ParamSection
              label="Sonore"
              icon={Volume2}
              unit="Hz"
              config={params.sound}
              onChange={(state, field, value) => updateParam('sound', state, field, value)}
            />
          </div>

          <div className="mt-8 border-t border-gray-100 pt-7">
            <button
              onClick={handleCreate}
              disabled={creating || !name.trim()}
              className="mx-auto flex h-11 w-[420px] max-w-full items-center justify-center rounded-lg bg-amber-500 text-sm font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? 'Ajout...' : 'Confirmer'}
            </button>
          </div>
        </div>
      </ModalShell>
    </Backdrop>
  );

  /* ── SETTINGS ────────────────────────────────────────────────────────────── */
  if (type === 'settings' && hive) return (
    <Backdrop onClose={onClose}>
      <ModalShell onClose={onClose}>
        <div className="border-b border-gray-100 px-8 py-7">
          <h2 className="pr-8 text-lg font-medium text-gray-900">
            Paramètres de la Ruche <span className="font-bold">{hive.name}</span>
          </h2>
        </div>

        <div className="px-12 py-7">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-700">Autoriser la transmission des données</p>
            <Toggle
              checked={enabled}
              onChange={handleToggleChange}
              disabled={updating}
            />
          </div>
          <p className="mt-4 max-w-sm text-xs leading-5 text-gray-300">
            Si désactivé, l'utilisateur ne pourra plus voir les graphiques ni recevoir
            d'alertes pour cette ruche.
          </p>
        </div>

        <div className="px-12 pb-8 flex justify-center gap-20">
          <button
            onClick={onClose}
            className="h-10 min-w-28 rounded-lg bg-gray-400 px-6 text-xs font-semibold text-white transition hover:bg-gray-500"
          >
            Annuler
          </button>
          <button
            onClick={handleSaveSettings}
            disabled={updating}
            className="h-10 min-w-28 rounded-lg bg-green-600 px-6 text-xs font-semibold text-white transition
                       hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {updating ? 'Validation...' : 'Valider'}
          </button>
        </div>
      </ModalShell>
    </Backdrop>
  );

  /* ── DELETE ──────────────────────────────────────────────────────────────── */
  if (type === 'delete' && hive) return (
    <Backdrop onClose={onClose}>
      <ModalShell onClose={onClose}>
        <ModalHeader
          color="red"
          icon={Trash2}
          title="Supprimer la ruche"
          subtitle="Cette action est irréversible"
        />

        <div className="px-6 py-5">
          <p className="text-sm text-gray-600">
            Voulez-vous vraiment supprimer{' '}
            <span className="font-semibold text-gray-800">«&nbsp;{hive.name}&nbsp;»</span>
            {hive.location_name && (
              <> <span className="text-gray-400">({hive.location_name})</span></>
            )}
            {' '}? Toutes ses données seront définitivement perdues.
          </p>
        </div>

        <div className="px-6 pb-6 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm text-gray-600 hover:bg-gray-100 transition"
          >
            Annuler
          </button>
          <button
            onClick={() => onDelete(hive)}
            disabled={deleting}
            className="px-5 py-2 rounded-xl text-sm font-semibold bg-red-500 text-white
                       hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {deleting ? 'Suppression…' : 'Supprimer'}
          </button>
        </div>
      </ModalShell>
    </Backdrop>
  );

  return null;
};

export default GestionHiveModal;
