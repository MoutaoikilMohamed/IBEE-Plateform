import React from 'react';
import { ChevronRight, Radio, ShieldCheck, AlertTriangle } from 'lucide-react';
import StatusCard from './components/StatusCard';
import { useDashboardStats } from '../../../hooks/useDashboardStats';

const HoneyIcon = () => (
  <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
    <rect width="42" height="42" rx="14" fill="#F59E0B" fillOpacity="0.12" />
    <path d="M11 20.9998L14.5 14.9375H21.5L25 20.9998L21.5 27.0621H14.5L11 20.9998ZM24.375 29.1873L27.875 23.1248H34.875L38.375 29.1873L34.875 35.2498H27.875L24.375 29.1873ZM24.375 12.8125L27.875 6.75H34.875L38.375 12.8125L34.875 18.875H27.875L24.375 12.8125Z" fill="#D97706"/>
  </svg>
);

const StateIcon = ({ urgent }) => (
  <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${urgent ? 'bg-red-100' : 'bg-emerald-100'}`}>
    <AlertTriangle className={`h-5 w-5 ${urgent ? 'text-red-500' : 'text-emerald-600'}`} />
  </div>
);

const SecurityIcon = () => (
  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100">
    <ShieldCheck className="h-5 w-5 text-blue-600" />
  </div>
);

const StatusField = () => {
  const {
    isLoading,
    totalHives,
    hasUrgent,
    alertCount,
    secureCount,
    doorOpenCount,
    totalWithData,
    openHives,
  } = useDashboardStats();

  const cards = [
    {
      label: 'Etat global',
      state: 'Ruches actives',
      title: isLoading ? null : `${totalHives}/${totalHives}`,
      subTitle: isLoading ? '...' : `${totalHives} ruche${totalHives > 1 ? 's' : ''} connectée${totalHives > 1 ? 's' : ''}`,
      hint: 'Vue consolidée du rucher actif',
      icon: <HoneyIcon />,
      tone: 'amber',
      isLoading,
    },
    {
      label: 'Etat d’attention',
      state: hasUrgent ? 'Urgent' : 'Stable',
      stateColor: hasUrgent ? 'text-red-600' : 'text-emerald-600',
      title: hasUrgent ? `${alertCount} alerte${alertCount > 1 ? 's' : ''}` : '0 alerte',
      subTitle: hasUrgent
        ? `${alertCount} ruche${alertCount > 1 ? 's' : ''} demande${alertCount > 1 ? 'nt' : ''} une vérification`
        : 'Aucune situation urgente détectée',
      hint: hasUrgent ? 'Suivi recommandé' : 'Situation maîtrisée',
      icon: <StateIcon urgent={hasUrgent} />,
      urgent: hasUrgent,
      tone: hasUrgent ? 'red' : 'emerald',
      isLoading,
    },
    {
      label: 'Etat de sécurité',
      state: 'Accès',
      stateColor: 'text-blue-600',
      title: isLoading ? null : `${secureCount}/${totalWithData || totalHives}`,
      subTitle: doorOpenCount > 0
        ? `${doorOpenCount} ruche${doorOpenCount > 1 ? 's' : ''} ouverte${doorOpenCount > 1 ? 's' : ''}`
        : 'Toutes les ruches sont sécurisées',
      hint: 'Portes et signaux de sécurité',
      icon: <SecurityIcon />,
      tone: 'blue',
      isLoading,
      openHives: doorOpenCount > 0 ? openHives : [],
    },
  ];

  return (
    <section className="rounded-[26px] border border-amber-100 bg-white p-4 sm:p-5 shadow-sm w-full">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Synthèse opérationnelle</p>
          <h2 className="mt-2 text-xl md:text-2xl font-bold text-slate-900">Lecture rapide de l’état du rucher</h2>
          <p className="mt-1 text-sm text-slate-500">Trois indicateurs pour évaluer l’activité, l’attention requise et la sécurité.</p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <Radio className="h-3.5 w-3.5" />
          Données mises à jour en continu
          <ChevronRight className="h-3.5 w-3.5" />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        {cards.map((card, i) => (
          <StatusCard key={i} card={card} />
        ))}
      </div>
    </section>
  );
};

export default StatusField;
