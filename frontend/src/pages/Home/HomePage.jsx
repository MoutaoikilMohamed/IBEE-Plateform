import React from 'react';
import { useParams } from 'react-router-dom';
import { Bell, Activity, ShieldCheck } from 'lucide-react';
import StatusField from './Cards/StatusField';
import HivesField from './Hives/HivesField';
import Notifications from './Notifications/Notifications';

const HomePage = () => {
  const { apiculteurId } = useParams();
  const id = Number(apiculteurId);

  return (
    <div className="flex h-full overflow-hidden relative bg-[radial-gradient(circle_at_top_right,_rgba(251,191,36,0.08),_transparent_28%),linear-gradient(180deg,_#fffdf9_0%,_#fffaf4_100%)]">
      <div className="flex-1 overflow-y-auto min-w-0">
        <div className="flex flex-col gap-5 p-4 sm:p-5 xl:p-6 pb-20 xl:pb-6">
          <section className="rounded-[26px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-3xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-600">Tableau de bord apiculteur</p>
                <h1 className="mt-2 text-2xl md:text-3xl font-bold text-slate-900">Supervision simple, claire et en direct de vos ruches</h1>
                <p className="mt-2 text-sm md:text-[15px] text-slate-500 leading-relaxed">
                  Suivez rapidement l’état du rucher, les alertes actives et les dernières activités sans quitter votre espace de pilotage.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-[260px] lg:w-[360px]">
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                  <div className="flex items-center gap-2 text-emerald-700">
                    <Activity className="h-4 w-4" />
                    <span className="text-xs font-semibold uppercase tracking-[0.16em]">Flux</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800">Mesures récentes</p>
                  <p className="text-xs text-slate-500 mt-1">Actualisation continue des données du rucher.</p>
                </div>
                <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3">
                  <div className="flex items-center gap-2 text-blue-700">
                    <ShieldCheck className="h-4 w-4" />
                    <span className="text-xs font-semibold uppercase tracking-[0.16em]">Sécurité</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800">Accès protégé</p>
                  <p className="text-xs text-slate-500 mt-1">Vision consolidée des ouvertures et signaux critiques.</p>
                </div>
                <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3">
                  <div className="flex items-center gap-2 text-amber-700">
                    <Bell className="h-4 w-4" />
                    <span className="text-xs font-semibold uppercase tracking-[0.16em]">Alertes</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800">Traitement guidé</p>
                  <p className="text-xs text-slate-500 mt-1">Consultez les notifications et priorisez les vérifications locales.</p>
                </div>
              </div>
            </div>
          </section>

          <StatusField apiculteurId={id} />
          <HivesField apiculteurId={id} />

          <div className="xl:hidden rounded-[26px] border border-amber-100 overflow-hidden bg-white shadow-sm">
            <Notifications apiculteurId={id} />
          </div>
        </div>
      </div>

      <div className="hidden xl:flex w-[360px] flex-shrink-0 overflow-hidden p-4 pl-0">
        <div className="w-full rounded-[26px] border border-amber-100 bg-white shadow-sm overflow-hidden">
          <Notifications apiculteurId={id} />
        </div>
      </div>
    </div>
  );
};

export default HomePage;
