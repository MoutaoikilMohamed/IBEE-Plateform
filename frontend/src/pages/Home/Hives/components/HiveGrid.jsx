import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useHiveRow } from '../hooks/useHiveRow';
import BatteryCell from './BatteryCell';
import SignalCell from './SignalCell';
import SecurityCell from './SecurityCell';
import HiveStateBadge from './HiveStateBadge';

const STATUS_STYLES = {
  Urgent: {
    badge: 'text-red-600 bg-red-50 border-red-200',
    card: 'border-red-200 bg-gradient-to-br from-white to-red-50/50',
  },
  Attention: {
    badge: 'text-amber-600 bg-amber-50 border-amber-200',
    card: 'border-amber-200 bg-gradient-to-br from-white to-amber-50/50',
  },
  Normale: {
    badge: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    card: 'border-slate-200 bg-white',
  },
};

const Stat = ({ label, value, alert = false, loading = false }) => (
  <div className="flex flex-col min-w-0 rounded-2xl bg-slate-50 px-3 py-2.5">
    <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 mb-1 truncate">{label}</p>
    {loading ? (
      <div className="h-5 w-12 bg-slate-100 rounded animate-pulse mt-1" />
    ) : (
      <p className={`text-base font-semibold truncate ${alert ? 'text-red-500' : 'text-slate-800'}`}>{value ?? '—'}</p>
    )}
  </div>
);

const HiveCard = ({ hive, onHiveClick }) => {
  const { isLoading, display } = useHiveRow(hive.id);
  const style = STATUS_STYLES[display.status] ?? STATUS_STYLES.Normale;

  return (
    <button
      type="button"
      onClick={() => onHiveClick(hive)}
      className={`group text-left rounded-[24px] border p-4 transition-all duration-250 hover:-translate-y-1 hover:shadow-[0_18px_35px_rgba(15,23,42,0.08)] ${style.card}`}
    >
      <div className="flex items-start justify-between gap-3 mb-4 min-w-0">
        <div className="min-w-0">
          <span className="text-sm font-bold text-slate-900 tracking-wide truncate block">{hive.name?.toUpperCase()}</span>
          <p className="mt-1 text-[11px] text-slate-400">Suivi instantané des mesures et de la sécurité</p>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
          <HiveStateBadge state={display.hive_state} confidence={display.ai_confidence} size="xs" />
          <span className={`text-[10px] font-semibold px-2 py-1 rounded-full border ${style.badge}`}>
            {display.status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="TEMPÉRATURE"
          value={display.temp != null ? `${display.temp.toFixed(1)}°C` : null}
          alert={display.tempColor === 'text-red-500'}
          loading={isLoading}
        />
        <Stat
          label="HUMIDITÉ"
          value={display.humidity != null ? `${display.humidity.toFixed(0)}%` : null}
          alert={display.humidityColor === 'text-red-500'}
          loading={isLoading}
        />
        <Stat
          label="SONORE"
          value={display.soundHz}
          alert={display.soundColor === 'text-red-500'}
          loading={isLoading}
        />
        <Stat
          label="POIDS"
          value={display.weight != null ? `${display.weight.toFixed(1)}kg` : null}
          loading={isLoading}
        />
      </div>

      {!isLoading && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <BatteryCell value={display.batteryPct} />
          <div className="flex items-center gap-2">
            <SignalCell rssi={display.rssi} urgent={display.urgent} />
            <SecurityCell doorOpen={display.doorOpen} />
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition-colors group-hover:bg-slate-900 group-hover:text-white">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
        </div>
      )}
    </button>
  );
};

const HiveGrid = ({ hives, onHiveClick }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
    {hives.map((hive) => (
      <HiveCard key={hive.id} hive={hive} onHiveClick={onHiveClick} />
    ))}
  </div>
);

export default HiveGrid;
