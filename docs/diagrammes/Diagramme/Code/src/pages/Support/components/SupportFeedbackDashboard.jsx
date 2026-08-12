import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Download,
  Frown,
  MessageSquareText,
  Smile,
  SmilePlus,
  UserRound,
} from 'lucide-react';
import { useFeedbackStats } from '../../../hooks/useFeedback';

const EMOJIS = ['😞', '🙁', '🙂', '😊', '🤩'];
const BAR_COLORS = ['bg-red-500', 'bg-rose-200', 'bg-gray-400', 'bg-amber-500', 'bg-green-500'];

const toApiDate = (date) => (date ? new Date(date).toISOString() : undefined);

const formatDate = (value) => {
  if (!value) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
};

const MetricCard = ({ title, value, suffix, helper, icon, tone }) => (
  <div className="rounded-xl bg-white p-7 shadow-sm ring-1 ring-gray-50">
    <div className="flex items-start justify-between">
      <p className="text-sm font-bold text-gray-800">{title}</p>
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
    </div>
    <div className="mt-9 flex items-end gap-2">
      <span className="text-3xl font-bold text-gray-900">{value}</span>
      <span className="pb-1 text-sm font-bold text-gray-700">{suffix}</span>
      {helper ? <span className="pb-1 text-xs text-gray-300">{helper}</span> : null}
    </div>
  </div>
);

const CommentCard = ({ feedback }) => {
  const role = feedback.user_role || 'User';
  const name = feedback.user_full_name || feedback.user_email?.split('@')[0] || 'User name';

  return (
    <article className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-100">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-blue-100 text-gray-300">
            <UserRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-gray-900">{name}</p>
            <p className="text-xs text-gray-400">{feedback.user_email}</p>
          </div>
        </div>
        <span className="text-2xl">{EMOJIS[feedback.rating] || EMOJIS[2]}</span>
      </div>

      <p className="mt-5 min-h-12 text-sm leading-5 text-gray-700">
        {feedback.comment}
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-gray-100 pt-4 text-xs text-gray-400">
        <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(feedback.created_at)}</span>
        <span>{feedback.apiculteur_name || 'Agri40'}</span>
        <span>{feedback.location || 'Sous massa, Agadir'}</span>
        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-500">{role}</span>
      </div>
    </article>
  );
};

const SupportFeedbackDashboard = ({ onBack }) => {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filters = useMemo(() => ({
    dateFrom: toApiDate(dateFrom),
    dateTo: toApiDate(dateTo),
  }), [dateFrom, dateTo]);

  const { data, isLoading } = useFeedbackStats(filters);

  const stats = data || {
    total: 0,
    satisfaction_rate: 0,
    dissatisfaction_rate: 0,
    distribution: [0, 1, 2, 3, 4].map((rating) => ({ rating, count: 0, percentage: 0 })),
    comments: [],
  };

  return (
    <div className="min-h-full bg-[#fbfaf7] p-4 md:p-6">
      <div className="min-h-[calc(100vh-48px)] rounded-[28px] bg-white px-8 py-7 shadow-sm md:px-12">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-100 text-gray-500 transition-colors hover:bg-gray-50"
            title="Retour"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="flex h-11 items-center gap-2 rounded-lg bg-green-600 px-8 text-sm font-bold text-white shadow-sm transition-colors hover:bg-green-700"
          >
            Excel <Download className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-9 grid gap-8 lg:grid-cols-3">
          <MetricCard
            title="Total des retours"
            value={stats.total}
            suffix="Feedbacks"
            icon={<MessageSquareText className="h-5 w-5 text-gray-500" />}
            tone="bg-gray-100"
          />
          <MetricCard
            title="Taux de satisfaction"
            value={`${stats.satisfaction_rate}%`}
            helper="/ La plupart sont satisfaits"
            icon={<Smile className="h-5 w-5 text-green-600" />}
            tone="bg-green-50"
          />
          <MetricCard
            title="Taux d'insatisfaction"
            value={`${stats.dissatisfaction_rate}%`}
            helper="/ Une faible minorité de retours négatifs"
            icon={<Frown className="h-5 w-5 text-red-500" />}
            tone="bg-red-50"
          />
        </div>

        <section className="mt-8 rounded-xl bg-white p-8 shadow-sm ring-1 ring-gray-50">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <h2 className="text-xl font-bold text-gray-800">Niveau de Satisfaction des Apiculteurs</h2>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 px-3 py-2">
              <CalendarDays className="h-4 w-4 text-gray-400" />
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className="text-xs text-gray-500 outline-none"
              />
              <span className="text-xs text-gray-300">Date de fin</span>
              <input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className="text-xs text-gray-500 outline-none"
              />
            </div>
          </div>

          <div className="mt-10 grid h-72 grid-cols-5 items-end gap-8 px-6">
            {stats.distribution.map((item) => (
              <div key={item.rating} className="flex h-full flex-col items-center justify-end gap-4">
                <span className={`text-sm font-bold ${item.rating <= 1 ? 'text-red-500' : item.rating === 4 ? 'text-green-500' : item.rating === 3 ? 'text-amber-500' : 'text-gray-500'}`}>
                  {item.percentage}%
                </span>
                <div
                  className={`w-8 rounded-full ${BAR_COLORS[item.rating]} transition-all`}
                  style={{ height: `${Math.max(item.percentage * 2.2, item.count ? 22 : 8)}px` }}
                />
                <span className="text-2xl">{EMOJIS[item.rating]}</span>
              </div>
            ))}
          </div>

          {isLoading ? <p className="mt-4 text-center text-sm text-gray-400">Chargement des retours...</p> : null}
        </section>

        <section className="mt-8">
          <h2 className="text-base font-bold text-gray-900">Commentaires ({stats.comments.length})</h2>
          {stats.comments.length === 0 ? (
            <div className="mt-5 flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 text-gray-400">
              <SmilePlus className="h-7 w-7" />
              <p className="mt-2 text-sm">Aucun commentaire client pour le moment.</p>
            </div>
          ) : (
            <div className="mt-5 grid gap-8 xl:grid-cols-2">
              {stats.comments.map((feedback) => <CommentCard key={feedback.id} feedback={feedback} />)}
            </div>
          )}

          {stats.comments.length > 0 ? (
            <div className="mt-8 text-center">
              <button type="button" className="rounded-md px-4 py-2 text-xs font-semibold text-gray-500 hover:bg-gray-50">Plus</button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
};

export default SupportFeedbackDashboard;
