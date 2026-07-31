import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock3,
  Expand,
  History,
  Info,
  MessageSquare,
  Radio,
  ShieldCheck,
  Thermometer,
  Droplets,
  Battery,
  DoorOpen,
  Activity,
  Layers3,
  FileText,
  Eye,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useDigitalTwin } from './hooks/useDigitalTwin';
import { useTwinEngine } from './hooks/useTwinEngine';
import TwinHiveCanvas from './components/TwinHiveCanvas';
import SensorInspector from './components/SensorInspector';

const statusClass = {
  normal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  critical: 'bg-red-50 text-red-700 border-red-200',
  offline: 'bg-slate-100 text-slate-600 border-slate-200',
};

const statusLabel = {
  normal: 'NORMAL',
  warning: 'WARNING',
  critical: 'CRITICAL',
  offline: 'OFFLINE',
};

const infoCards = {
  lastMeasure: { icon: Clock3, title: 'Dernière observation' },
  status: { icon: Activity, title: 'Sévérité globale' },
  revision: { icon: Layers3, title: 'Révision' },
  policy: { icon: ShieldCheck, title: 'Politique active' },
  signals: { icon: Eye, title: 'Signaux à suivre' },
};

function fmtDate(value) {
  if (!value) return '--:--:--';
  return new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function valueOrDash(value, unit = '') {
  if (value === null || value === undefined || value === '') return '--';
  return `${value}${unit}`;
}

function SummaryCard({ tone = 'slate', title, value, subtitle, icon: Icon, badge }) {
  const styles = {
    slate: 'border-slate-100 bg-white',
    amber: 'border-amber-100 bg-amber-50/50',
    blue: 'border-blue-100 bg-blue-50/50',
    green: 'border-emerald-100 bg-emerald-50/50',
  };
  return (
    <div className={`rounded-[22px] border p-4 shadow-sm ${styles[tone]}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl border border-white bg-white shadow-sm text-amber-500">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{title}</p>
            <p className="mt-1 truncate text-lg font-bold text-slate-900">{value}</p>
            {subtitle ? <p className="mt-1 text-xs text-slate-500">{subtitle}</p> : null}
          </div>
        </div>
        {badge ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">{badge}</span> : null}
      </div>
    </div>
  );
}

function ActionButton({ icon: Icon, children, active = false, primary = false, onClick }) {
  const cls = primary
    ? 'border-amber-500 bg-amber-500 text-white hover:bg-amber-600 hover:border-amber-600'
    : active
      ? 'border-slate-900 bg-slate-900 text-white'
      : 'border-slate-200 bg-white text-slate-700 hover:border-amber-200 hover:bg-amber-50';
  return (
    <button type="button" onClick={onClick} className={`inline-flex h-11 items-center gap-2 rounded-2xl border px-4 text-sm font-semibold transition-all ${cls}`}>
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}

function FullscreenTwin({ open, onClose, canvas, rightPanel, footerSections, title }) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] bg-slate-950/45 backdrop-blur-sm p-4">
      <div className="mx-auto flex h-full max-w-[1780px] flex-col overflow-hidden rounded-[32px] border border-white/20 bg-[#f8fafc] shadow-[0_30px_120px_rgba(15,23,42,0.32)]">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Operational Twin</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">Vue détaillée spéciale apiculteur du jumeau numérique.</p>
          </div>
          <ActionButton icon={ArrowLeft} onClick={onClose}>Réduire</ActionButton>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-hidden p-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-h-0 overflow-auto">{canvas}</div>
          <div className="min-h-0 space-y-5 overflow-auto">{rightPanel}</div>
        </div>
        <div className="grid grid-cols-1 gap-5 border-t border-slate-200 bg-white p-5 lg:grid-cols-2">
          {footerSections}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function DigitalTwinPage() {
  const navigate = useNavigate();
  const { apiculteurId, hives, selectedHiveId, isLoading, isError, twin } = useDigitalTwin();
  const { ruche, hivePose, sensors, selectedSensor, selectedSensorId, setSelectedSensorId, moveSensor, moveHive, rotateHive } = useTwinEngine({
    hive: twin?.hive,
    latest: twin?.latest,
    thresholds: twin?.thresholds,
  });

  const [panelMode, setPanelMode] = useState('sensor');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const base = `/apiculteurs/${apiculteurId}`;

  const status = ruche?.status || 'normal';
  const signalCount = sensors?.length || 0;
  const latest = twin?.latest || {};
  const history = twin?.history || [];
  const lastObservedAt = latest.ts;
  const notes = useMemo(
    () => [
      {
        title: 'Lecture métier',
        text: `Le jumeau permet à l’apiculteur de visualiser l’état logique de ${ruche?.name || 'la ruche'} sans intervenir sur la projection système.`,
        tone: 'amber',
      },
      {
        title: 'Rappel opérationnel',
        text: 'Les états affichés reflètent la dernière observation admissible reçue par la plateforme.',
        tone: 'slate',
      },
    ],
    [ruche?.name],
  );

  const miniHistory = useMemo(() => history.slice(-8).reverse(), [history]);

  if (isLoading) return <div className="p-6 text-sm text-slate-500">Chargement du Digital Twin…</div>;
  if (isError || !selectedHiveId) return <div className="p-6 text-sm text-red-500">Impossible de charger le Digital Twin.</div>;

  const scene = (
    <TwinHiveCanvas
      ruche={ruche}
      hivePose={hivePose}
      sensors={sensors}
      selectedSensorId={selectedSensorId}
      onSelectSensor={setSelectedSensorId}
      onMoveSensor={moveSensor}
      onMoveHive={moveHive}
      onRotateHive={rotateHive}
      signalCount={signalCount}
      apiculteurMode
    />
  );

  const rightPanel = (
    <>
      <div className="rounded-[28px] border border-slate-100 bg-white p-3 shadow-sm">
        <div className="mb-3 flex items-center gap-2 rounded-2xl bg-slate-50 p-2">
          {[
            { key: 'sensor', label: 'Capteur', icon: Thermometer },
            { key: 'history', label: 'Historique', icon: History },
            { key: 'notes', label: 'Remarques', icon: MessageSquare },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setPanelMode(key)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${panelMode === key ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-white'}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
        {panelMode === 'sensor' && <SensorInspector selectedSensor={selectedSensor} sensors={sensors} compact />}
        {panelMode === 'history' && (
          <div className="space-y-3 p-2">
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Dernières observations</p>
              <div className="mt-3 space-y-2">
                {miniHistory.length ? miniHistory.map((point, index) => (
                  <div key={`${point.ts}-${index}`} className="rounded-2xl bg-white p-3 border border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800">{fmtDate(point.ts)}</p>
                      <span className="text-[10px] font-semibold text-slate-400">Observation</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-500">
                      <span>Temp. <b className="text-slate-700">{valueOrDash(point.temperature_c, '°C')}</b></span>
                      <span>Hum. <b className="text-slate-700">{valueOrDash(point.humidity_pct, '%')}</b></span>
                      <span>Batt. <b className="text-slate-700">{valueOrDash(point.battery_v, 'V')}</b></span>
                      <span>Porte <b className="text-slate-700">{point.door_open == null ? '--' : point.door_open ? 'Ouverte' : 'Fermée'}</b></span>
                    </div>
                  </div>
                )) : <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-400">Aucune observation historique.</div>}
              </div>
            </div>
          </div>
        )}
        {panelMode === 'notes' && (
          <div className="space-y-3 p-2">
            {notes.map((note) => (
              <div key={note.title} className={`rounded-2xl border p-4 ${note.tone === 'amber' ? 'border-amber-100 bg-amber-50' : 'border-slate-100 bg-slate-50'}`}>
                <p className="text-sm font-bold text-slate-800">{note.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{note.text}</p>
              </div>
            ))}
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
              Cette vue est conçue pour la lecture et la compréhension par l’apiculteur ; elle n’ouvre aucune action de coordination technique.
            </div>
          </div>
        )}
      </div>
    </>
  );

  const footerSections = (
    <>
      <div className="rounded-[26px] border border-slate-100 bg-[#fffdfa] p-5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-amber-600" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Mini historique</p>
        </div>
        <div className="mt-4 flex h-36 items-end gap-1.5">
          {(history.slice(-24)).map((point, index) => {
            const v = Math.max(10, Math.min(100, ((point.temperature_c ?? 25) / 50) * 100));
            return (
              <div key={`${point.ts}-${index}`} className="group relative flex-1 rounded-t-xl bg-gradient-to-t from-amber-500 via-orange-400 to-yellow-300" style={{ height: `${v}%` }}>
                <span className="pointer-events-none absolute -top-8 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[10px] text-white group-hover:block">
                  {valueOrDash(point.temperature_c, '°C')}
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-slate-500">Aperçu compact de la température récente observée par la plateforme.</p>
      </div>
      <div className="rounded-[26px] border border-slate-100 bg-[#fffdfa] p-5">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-amber-600" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Annotations et lecture terrain</p>
        </div>
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
            Observation métier : le capteur <span className="font-semibold">{selectedSensor?.id || '--'}</span> est actuellement mis en avant pour faciliter la lecture visuelle.
          </div>
          <div className="rounded-2xl border border-slate-100 bg-white p-4 text-sm text-slate-600">
            Système : le jumeau numérique est synchronisé à partir des mesures admissibles et propose une représentation simplifiée pour l’apiculteur.
          </div>
          <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-700 flex items-start gap-2">
            <Info className="h-4 w-4 mt-0.5" />
            Cette vue reprend l’esprit du Twin superviseur tout en restant centrée sur la consultation, la compréhension et le suivi métier côté apiculteur.
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      <div className="h-full overflow-y-auto bg-[linear-gradient(180deg,_#f7f8fb_0%,_#f3f5f9_100%)] p-4 sm:p-5 lg:p-6">
        <div className="mx-auto max-w-[1750px] space-y-5">
          <section className="rounded-[30px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => navigate(`${base}/dashboard`)}
                  className="mt-1 flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Operational Twin</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <h1 className="text-3xl font-bold text-slate-900">{ruche.name}</h1>
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClass[status]}`}>{statusLabel[status]}</span>
                  </div>
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">
                    Vue métier inspirée de l’interface superviseur, adaptée à l’apiculteur pour consulter l’état opérationnel de la ruche, ses capteurs logiques et son historique récent.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 lg:justify-end">
                <ActionButton icon={Radio} active>Vue de lecture</ActionButton>
                <ActionButton icon={History} onClick={() => setPanelMode('history')}>Historique</ActionButton>
                <ActionButton icon={MessageSquare} onClick={() => setPanelMode('notes')}>Remarques</ActionButton>
                <ActionButton icon={Expand} primary onClick={() => setIsFullscreen(true)}>Agrandir</ActionButton>
                <select
                  value={selectedHiveId}
                  onChange={(event) => navigate(`${base}/digital-twin/${event.target.value}`)}
                  className="h-11 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none focus:border-amber-300"
                >
                  {hives.map((hive) => <option key={hive.id} value={hive.id}>{hive.name}</option>)}
                </select>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            <SummaryCard tone="amber" icon={infoCards.status.icon} title={infoCards.status.title} value={statusLabel[status]} subtitle="état agrégé observable" />
            <SummaryCard tone="slate" icon={infoCards.lastMeasure.icon} title={infoCards.lastMeasure.title} value={fmtDate(lastObservedAt)} subtitle="instant de la dernière lecture" />
            <SummaryCard tone="blue" icon={infoCards.revision.icon} title={infoCards.revision.title} value={history.length ? String(history.length) : '1'} subtitle="révisions consultables" />
            <SummaryCard tone="green" icon={infoCards.policy.icon} title={infoCards.policy.title} value="1.0.0" subtitle="politique de lecture active" />
            <SummaryCard tone="slate" icon={infoCards.signals.icon} title={infoCards.signals.title} value={String(signalCount)} subtitle="capteurs logiques visibles" />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-5">
              {scene}
            </div>
            <div className="space-y-5">
              {rightPanel}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {footerSections}
          </div>
        </div>
      </div>

      <FullscreenTwin
        open={isFullscreen}
        onClose={() => setIsFullscreen(false)}
        title={ruche.name}
        canvas={scene}
        rightPanel={rightPanel}
        footerSections={footerSections}
      />
    </>
  );
}
