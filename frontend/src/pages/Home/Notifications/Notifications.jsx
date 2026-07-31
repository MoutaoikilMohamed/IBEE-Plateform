import React, { useMemo, useState } from 'react';
import { Bell, SlidersHorizontal, ShieldAlert, Thermometer, Droplets } from 'lucide-react';
import { useNotifications } from '../../../hooks/useNotifications';
import NotificationItem from './components/Notification';
import { useParams } from 'react-router-dom';

const Notifications = () => {
  const { apiculteurId } = useParams();
  const { data: notifications = [], isLoading } = useNotifications(apiculteurId);

  const [dismissed, setDismissed] = useState(new Set());
  const dismiss = (id) => setDismissed((prev) => new Set([...prev, id]));
  const dismissAll = () => setDismissed(new Set(notifications.map((n) => n.id)));

  const visible = notifications.filter((n) => !dismissed.has(n.id));
  const count = visible.length;

  const stats = useMemo(() => {
    const humidity = visible.filter((n) => n.type === 'humidity').length;
    const temperature = visible.filter((n) => n.type === 'temperature').length;
    const security = visible.filter((n) => n.type === 'security' || n.type === 'geofencing').length;
    return { humidity, temperature, security };
  }, [visible]);

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      <div className="px-5 pt-5 pb-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Centre de notifications</p>
            <h2 className="mt-2 text-lg font-bold text-slate-900">Alertes et événements récents</h2>
          </div>
          <div className="flex items-center gap-2">
            {count > 0 && (
              <button
                type="button"
                onClick={dismissAll}
                className="text-xs font-semibold text-slate-400 transition-colors hover:text-red-500"
              >
                Effacer tous
              </button>
            )}
            <button className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors">
              <Bell className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm text-slate-500">
            {isLoading ? 'Chargement...' : count === 0 ? 'Aucune alerte active' : `${count} notification${count > 1 ? 's' : ''} active${count > 1 ? 's' : ''}`}
          </p>
          <button className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 transition-colors">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filtres
          </button>
        </div>

        {!isLoading && count > 0 && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="rounded-2xl border border-blue-100 bg-blue-50 px-3 py-2.5">
              <div className="flex items-center gap-2 text-blue-600">
                <Droplets className="w-3.5 h-3.5" />
                <span className="text-[11px] uppercase tracking-[0.18em] font-semibold">Humidité</span>
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900">{stats.humidity}</p>
            </div>
            <div className="rounded-2xl border border-red-100 bg-red-50 px-3 py-2.5">
              <div className="flex items-center gap-2 text-red-600">
                <Thermometer className="w-3.5 h-3.5" />
                <span className="text-[11px] uppercase tracking-[0.18em] font-semibold">Température</span>
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900">{stats.temperature}</p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50 px-3 py-2.5">
              <div className="flex items-center gap-2 text-amber-600">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span className="text-[11px] uppercase tracking-[0.18em] font-semibold">Sécurité</span>
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900">{stats.security}</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3 bg-[#fffdfa]">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 rounded-2xl bg-slate-50 animate-pulse" />)
        ) : count === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 py-10">
            <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center">
              <Bell className="w-5 h-5 text-emerald-500" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-800">Aucune alerte active</p>
              <p className="mt-1 text-xs text-slate-400">Toutes les ruches fonctionnent normalement pour le moment.</p>
            </div>
          </div>
        ) : (
          visible.map((n) => <NotificationItem key={n.id} notification={n} onDismiss={dismiss} />)
        )}
      </div>
    </div>
  );
};

export default Notifications;
