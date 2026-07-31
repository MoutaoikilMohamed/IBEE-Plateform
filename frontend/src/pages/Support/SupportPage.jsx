import React, { useMemo, useState } from 'react';
import {
  Plus,
  ChevronRight,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Pencil,
  Trash2,
  ArrowLeft,
  LifeBuoy,
  Search,
  MessageSquareText,
  Sparkles,
  Filter,
  BadgeHelp,
} from 'lucide-react';
import { useCreateTicket, useTickets, useUpdateTicket, useDeleteTicket } from '../../hooks/useSupport';
import {
  TICKET_TYPES,
  TICKET_PRIORITIES,
  getStatusStyle,
  getPriorityStyle,
  getTypeInfo,
  formatDate,
} from './config/ticketConfig';

const StatusBadge = ({ status }) => {
  const s = getStatusStyle(status);
  return <span className={`text-[11px] font-semibold px-2 py-1 rounded-full border ${s.color}`}>{s.label}</span>;
};

const PriorityBadge = ({ priority }) => {
  const p = getPriorityStyle(priority);
  return <span className={`text-[11px] font-semibold px-2 py-1 rounded-full border ${p.color}`}>{p.label}</span>;
};

const SectionTitle = ({ icon: Icon, label, title, desc }) => (
  <div>
    <div className="flex items-center gap-2 text-amber-700">
      {Icon && <Icon className="h-4 w-4" />}
      <span className="text-[11px] font-semibold uppercase tracking-[0.2em]">{label}</span>
    </div>
    <h2 className="mt-2 text-xl font-bold text-slate-900">{title}</h2>
    {desc && <p className="mt-1 text-sm text-slate-500">{desc}</p>}
  </div>
);

const DrawerShell = ({ children, onClose }) => (
  <div className="fixed inset-0 z-50 flex justify-end">
    <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-sm" onClick={onClose} />
    <div className="relative h-full w-full max-w-xl overflow-hidden border-l border-slate-200 bg-white shadow-[0_25px_80px_rgba(15,23,42,0.2)]">
      {children}
    </div>
  </div>
);

const TicketDrawer = ({ ticket, onClose, onEdit }) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { mutate: deleteTicket, isPending: isDeleting } = useDeleteTicket();
  const type = getTypeInfo(ticket.type);
  const canEdit = ticket.status === 'ouvert';

  const handleDelete = () => {
    deleteTicket(ticket.id, { onSuccess: onClose });
  };

  return (
    <DrawerShell onClose={onClose}>
      <div className="flex h-full flex-col">
        <div className="border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-lg">{type.icon}</span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{type.label}</p>
                  <div className="mt-1 flex items-center gap-2 flex-wrap">
                    <StatusBadge status={ticket.status} />
                    <PriorityBadge priority={ticket.priority} />
                  </div>
                </div>
              </div>
              <h3 className="text-xl font-bold text-slate-900 leading-tight">{ticket.title}</h3>
              <p className="mt-2 text-sm text-slate-400">Créé le {formatDate(ticket.created_at)}</p>
            </div>
            <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-[#fffdfa]">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Description</p>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{ticket.description}</p>
          </div>

          {ticket.response ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Réponse du support
              </p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-emerald-800">{ticket.response}</p>
              {ticket.responded_at && <p className="mt-3 text-xs text-emerald-600">Répondu le {formatDate(ticket.responded_at)}</p>}
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">
                <Clock3 className="h-4 w-4" /> Suivi du traitement
              </p>
              <p className="mt-3 text-sm leading-relaxed text-amber-800">
                Votre ticket est toujours en cours d’analyse. Vous serez notifié dès qu’un retour du support sera disponible.
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Conseils</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
              <li>Gardez un titre précis pour faciliter la qualification de la demande.</li>
              <li>Décrivez l’impact observé sur la ruche, la supervision ou l’accès à la plateforme.</li>
              <li>Utilisez la priorité urgente uniquement si l’activité est réellement bloquée.</li>
            </ul>
          </div>
        </div>

        {canEdit && (
          <div className="border-t border-slate-100 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onEdit(ticket)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-amber-300 hover:bg-amber-50"
              >
                <Pencil className="h-4 w-4" /> Modifier
              </button>

              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-500 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" /> Supprimer
                </button>
              ) : (
                <div className="flex w-full items-center gap-2 rounded-2xl border border-red-100 bg-red-50 p-2 sm:w-auto">
                  <button
                    onClick={handleDelete}
                    disabled={isDeleting}
                    className="rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-600 disabled:opacity-60"
                  >
                    {isDeleting ? 'Suppression…' : 'Confirmer'}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-white"
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </DrawerShell>
  );
};

const EditTicketForm = ({ ticket, onClose }) => {
  const { mutate, isPending } = useUpdateTicket();
  const [form, setForm] = useState({ title: ticket.title, description: ticket.description });
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (form.title.trim().length < 5) e.title = 'Minimum 5 caractères';
    if (form.description.trim().length < 10) e.description = 'Minimum 10 caractères';
    return e;
  };

  const handleSubmit = () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    mutate({ id: ticket.id, data: form }, { onSuccess: onClose });
  };

  return (
    <DrawerShell onClose={onClose}>
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-slate-100 bg-white px-6 py-5">
          <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><ArrowLeft className="h-4 w-4" /></button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Ticket support</p>
            <h3 className="text-lg font-bold text-slate-900">Modifier la demande</h3>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#fffdfa] px-6 py-5 space-y-5">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Titre</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className={`mt-2 h-11 w-full rounded-2xl border bg-white px-4 text-sm text-slate-700 outline-none ${errors.title ? 'border-red-300' : 'border-slate-200 focus:border-amber-300'}`}
            />
            {errors.title && <p className="mt-2 text-xs text-red-500">{errors.title}</p>}
          </div>
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={8}
              className={`mt-2 w-full rounded-2xl border bg-white px-4 py-3 text-sm text-slate-700 outline-none resize-none ${errors.description ? 'border-red-300' : 'border-slate-200 focus:border-amber-300'}`}
            />
            {errors.description && <p className="mt-2 text-xs text-red-500">{errors.description}</p>}
          </div>
        </div>

        <div className="border-t border-slate-100 bg-white p-4 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50">Annuler</button>
          <button onClick={handleSubmit} disabled={isPending} className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60">
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Enregistrement…</> : 'Enregistrer'}
          </button>
        </div>
      </div>
    </DrawerShell>
  );
};

const CreateTicketForm = ({ onClose }) => {
  const { mutate, isPending } = useCreateTicket();
  const [form, setForm] = useState({ title: '', description: '', type: 'assistance', priority: 'normale' });
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (form.title.trim().length < 5) e.title = 'Minimum 5 caractères';
    if (form.description.trim().length < 10) e.description = 'Minimum 10 caractères';
    return e;
  };

  const handleSubmit = () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    setErrors({});
    mutate(form, { onSuccess: onClose });
  };

  return (
    <DrawerShell onClose={onClose}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 bg-white px-6 py-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Nouveau ticket</p>
            <h3 className="text-lg font-bold text-slate-900">Créer une demande support</h3>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#fffdfa] px-6 py-5 space-y-5">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Type de demande</label>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TICKET_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, type: t.value }))}
                  className={`rounded-2xl border p-3 text-left transition-all ${form.type === t.value ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                >
                  <div className="flex items-start gap-3">
                    <span className="text-xl">{t.icon}</span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{t.label}</p>
                      <p className="mt-1 text-xs text-slate-400">{t.desc}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Priorité</label>
            <div className="mt-3 flex flex-wrap gap-2">
              {TICKET_PRIORITIES.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, priority: p.value }))}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${form.priority === p.value ? p.color : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Titre</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Résumez votre besoin ou votre problème"
              className={`mt-2 h-11 w-full rounded-2xl border bg-white px-4 text-sm text-slate-700 outline-none ${errors.title ? 'border-red-300' : 'border-slate-200 focus:border-amber-300'}`}
            />
            {errors.title && <p className="mt-2 text-xs text-red-500">{errors.title}</p>}
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Décrivez le contexte, l’impact et les étapes qui vous ont mené au problème…"
              rows={8}
              className={`mt-2 w-full rounded-2xl border bg-white px-4 py-3 text-sm text-slate-700 outline-none resize-none ${errors.description ? 'border-red-300' : 'border-slate-200 focus:border-amber-300'}`}
            />
            {errors.description && <p className="mt-2 text-xs text-red-500">{errors.description}</p>}
          </div>
        </div>

        <div className="border-t border-slate-100 bg-white p-4 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50">Annuler</button>
          <button onClick={handleSubmit} disabled={isPending} className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60">
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Envoi…</> : 'Envoyer'}
          </button>
        </div>
      </div>
    </DrawerShell>
  );
};

const TicketRow = ({ ticket, onClick }) => {
  const type = getTypeInfo(ticket.type);
  return (
    <button
      onClick={() => onClick(ticket)}
      className="group w-full rounded-2xl border border-slate-100 bg-white px-4 py-4 text-left transition-all hover:-translate-y-0.5 hover:border-amber-200 hover:bg-amber-50/30 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-lg flex-shrink-0">{type.icon}</span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-800 truncate">{ticket.title}</p>
            <p className="mt-1 text-xs text-slate-400">{formatDate(ticket.created_at)}</p>
            <p className="mt-2 line-clamp-2 text-sm text-slate-500">{ticket.description}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          <ChevronRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-amber-500" />
        </div>
      </div>
    </button>
  );
};

const SupportPage = () => {
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const { data: tickets = [], isLoading } = useTickets();

  const stats = useMemo(() => ({
    total: tickets.length,
    open: tickets.filter((t) => t.status === 'ouvert').length,
    progress: tickets.filter((t) => t.status === 'en_cours').length,
    resolved: tickets.filter((t) => t.status === 'resolu').length,
  }), [tickets]);

  const filteredTickets = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      const statusOk = statusFilter === 'all' ? true : ticket.status === statusFilter;
      const searchOk = !needle
        ? true
        : [ticket.title, ticket.description, getTypeInfo(ticket.type).label].join(' ').toLowerCase().includes(needle);
      return statusOk && searchOk;
    });
  }, [tickets, search, statusFilter]);

  const handleEdit = (ticket) => {
    setSelected(null);
    setEditing(ticket);
  };

  const filters = [
    { id: 'all', label: 'Toutes' },
    { id: 'ouvert', label: 'Ouvertes' },
    { id: 'en_cours', label: 'En cours' },
    { id: 'resolu', label: 'Résolues' },
  ];

  return (
    <>
      <div className="h-full overflow-y-auto bg-[linear-gradient(180deg,_#fffdf9_0%,_#fffaf4_100%)] p-4 sm:p-5 lg:p-6">
        <div className="mx-auto max-w-[1600px] space-y-5">
          <section className="rounded-[28px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-3xl">
                <SectionTitle
                  icon={LifeBuoy}
                  label="Support"
                  title="Assistance et suivi de vos demandes"
                  desc="Créez un ticket, suivez son traitement et retrouvez les réponses du support depuis un espace clair et structuré."
                />
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Suivi centralisé des tickets
                </div>
                <button
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-amber-600 hover:shadow-lg hover:shadow-amber-500/20"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.5} />
                  Nouveau ticket
                </button>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            {[
              { label: 'Total', value: stats.total, hint: 'tous les tickets', tone: 'bg-slate-50 border-slate-200 text-slate-700', icon: BadgeHelp },
              { label: 'Ouverts', value: stats.open, hint: 'en attente de prise en charge', tone: 'bg-blue-50 border-blue-200 text-blue-700', icon: AlertCircle },
              { label: 'En cours', value: stats.progress, hint: 'en analyse par le support', tone: 'bg-amber-50 border-amber-200 text-amber-700', icon: Clock3 },
              { label: 'Résolus', value: stats.resolved, hint: 'traités avec réponse', tone: 'bg-emerald-50 border-emerald-200 text-emerald-700', icon: CheckCircle2 },
            ].map(({ label, value, hint, tone, icon: Icon }) => (
              <div key={label} className={`rounded-[24px] border px-4 py-4 ${tone} bg-white shadow-sm`}>
                <div className="flex items-center gap-2"><Icon className="h-4 w-4" /><span className="text-[11px] font-semibold uppercase tracking-[0.16em]">{label}</span></div>
                <p className="mt-3 text-3xl font-bold text-slate-900">{value}</p>
                <p className="mt-1 text-xs text-slate-500">{hint}</p>
              </div>
            ))}
          </div>

          <section className="rounded-[28px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 bg-gradient-to-b from-slate-50 to-white">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Mes demandes</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Historique et état des tickets</h3>
                </div>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="relative min-w-[250px]">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Rechercher un ticket"
                      className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-700 outline-none focus:border-amber-300"
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400"><Filter className="h-3.5 w-3.5" /> Filtrer</span>
                    {filters.map((filter) => (
                      <button
                        key={filter.id}
                        type="button"
                        onClick={() => setStatusFilter(filter.id)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${statusFilter === filter.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-[#fffdfa]">
              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-white border border-slate-100 animate-pulse" />)}
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-[26px] border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><MessageSquareText className="h-6 w-6" /></span>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">Aucun ticket correspondant</h3>
                  <p className="mt-2 max-w-md text-sm text-slate-500">
                    {tickets.length === 0
                      ? "Vous n'avez encore envoyé aucune demande. Créez votre premier ticket pour contacter le support."
                      : 'Aucune demande ne correspond au filtre ou à la recherche en cours.'}
                  </p>
                  <button
                    onClick={() => setShowCreate(true)}
                    className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-600"
                  >
                    <Plus className="h-4 w-4" /> Créer une demande
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onClick={setSelected} />)}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {showCreate && <CreateTicketForm onClose={() => setShowCreate(false)} />}
      {selected && <TicketDrawer ticket={selected} onClose={() => setSelected(null)} onEdit={handleEdit} />}
      {editing && <EditTicketForm ticket={editing} onClose={() => setEditing(null)} />}
    </>
  );
};

export default SupportPage;
