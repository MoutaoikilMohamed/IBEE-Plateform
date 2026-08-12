import React from 'react';
import { Search, List, LayoutGrid, PlusCircle, Filter, Layers3, RefreshCw } from 'lucide-react';
import { useHivesField } from './hooks/useHivesField';
import HiveRow from './components/HiveRow';
import HiveModal from './components/HiveModal';
import HiveGrid from './components/HiveGrid';
import { useNavigate, useParams } from 'react-router';
import { useGestionHives } from '../../Gestion/hooks/useGestionHives';
import GestionHiveModal from '../../Gestion/components/GestionHiveModal';

const COLUMNS = [
  { key: 'name', label: 'Ruche ID' },
  { key: 'etat', label: 'Etat' },
  { key: 'batterie', label: 'Batterie' },
  { key: 'sonore', label: 'Sonore' },
  { key: 'humidite', label: 'Humidité' },
  { key: 'temperature', label: 'Température' },
  { key: 'signal', label: 'Signal' },
  { key: 'securite', label: 'Sécurité' },
];

const FILTER_OPTIONS = ['Toutes', 'Urgente', 'Attention', 'Normale'];

const PaginationBtn = ({ onClick, disabled, active, children }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`
      flex items-center justify-center rounded-xl py-2 px-3
      border text-[13px] transition-colors
      ${
        active
          ? 'bg-amber-500 border-amber-500 text-white font-medium'
          : 'bg-white border-slate-200 text-slate-500 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800'
      }
      disabled:opacity-35 disabled:cursor-not-allowed disabled:pointer-events-none
    `}
  >
    {children}
  </button>
);

const HivesField = () => {
  const navigate = useNavigate();
  const { apiculteurId } = useParams();
  const { modal, openCreate, closeModal, handleCreate, creating } = useGestionHives(apiculteurId);

  const {
    paginated,
    filtered,
    page,
    totalPages,
    setPage,
    isLoading,
    isError,
    error,
    search,
    setSearch,
    filter,
    setFilter,
    view,
    setView,
    selectedHive,
    closeHiveModal,
    lastUpdateLabel,
  } = useHivesField();

  if (isError) {
    const isUnauthorized = error?.response?.status === 401;
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-600">
        {isUnauthorized
          ? 'Votre session a expiré. Veuillez vous reconnecter.'
          : 'Impossible de charger les ruches. Vérifiez que le backend est accessible.'}
      </div>
    );
  }

  const filteredCount = filtered.length;
  const currentPageCount = paginated.length;

  return (
    <>
      <section className="flex flex-col gap-4 p-4 sm:p-5 border border-amber-100 rounded-[26px] bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Rucher</p>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold text-slate-900">Les ruches</h2>
            <p className="mt-1 text-sm text-slate-500">Consultez, filtrez et explorez rapidement l’état détaillé de chaque ruche.</p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-500 px-4 text-sm font-semibold text-white transition-all hover:bg-amber-600 hover:shadow-lg hover:shadow-amber-500/20"
          >
            <PlusCircle className="h-4 w-4" />
            Ajouter une ruche
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2 text-slate-500">
              <Layers3 className="h-4 w-4" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Résultat</span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{isLoading ? '...' : filteredCount}</p>
            <p className="text-xs text-slate-500 mt-1">ruches visibles selon les filtres</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2 text-slate-500">
              <Filter className="h-4 w-4" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Filtre actif</span>
            </div>
            <p className="mt-2 text-lg font-bold text-slate-900">{filter}</p>
            <p className="text-xs text-slate-500 mt-1">mode d’affichage : {view === 'grid' ? 'grille' : 'liste'}</p>
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3">
            <div className="flex items-center gap-2 text-emerald-600">
              <RefreshCw className="h-4 w-4" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Actualisation</span>
            </div>
            <p className="mt-2 text-lg font-bold text-slate-900">{lastUpdateLabel ?? 'En direct'}</p>
            <p className="text-xs text-slate-500 mt-1">{currentPageCount} ruche{currentPageCount > 1 ? 's' : ''} sur cette page</p>
          </div>
        </div>

        <div className="rounded-[22px] border border-slate-200 bg-[#fffdfa] p-3 sm:p-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="relative flex-1 min-w-44 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
              <input
                type="text"
                placeholder="Rechercher une ruche, une mesure ou un état"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-4 rounded-2xl border border-slate-200 bg-white text-sm text-slate-700 placeholder:text-slate-300 focus:outline-none focus:border-amber-300 focus:ring-4 focus:ring-amber-50 transition"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center border border-slate-200 rounded-2xl overflow-hidden bg-white p-1">
                {[
                  { id: 'grid', Icon: LayoutGrid, label: 'Grille' },
                  { id: 'list', Icon: List, label: 'Liste' },
                ].map(({ id, Icon, label }) => (
                  <button
                    key={id}
                    onClick={() => setView(id)}
                    className={`inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm transition-colors ${
                      view === id ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                    title={label}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="h-11 px-4 rounded-2xl border border-slate-200 bg-white text-sm text-slate-600 focus:outline-none focus:border-amber-300 focus:ring-4 focus:ring-amber-50 cursor-pointer"
              >
                {FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {view === 'list' ? (
          <div className="overflow-x-auto rounded-[22px] border border-slate-100 bg-white -mx-1">
            <div className="min-w-[760px] px-1">
              <table className="w-full" style={{ borderCollapse: 'separate', borderSpacing: '0 4px' }}>
                <thead>
                  <tr>
                    {COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className="px-4 py-3 text-left border-b border-slate-100 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="border-b border-slate-50">
                        {COLUMNS.map((col) => (
                          <td key={col.key} className="px-4 py-4">
                            <div className="h-4 w-16 bg-slate-100 rounded animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={COLUMNS.length} className="px-4 py-12 text-center text-sm text-slate-400">
                        {search
                          ? `Aucune ruche trouvée pour "${search}"`
                          : filter !== 'Toutes'
                            ? `Aucune ruche en état "${filter}" pour le moment.`
                            : 'Aucune ruche enregistrée.'}
                      </td>
                    </tr>
                  ) : (
                    paginated.map((hive) => (
                      <HiveRow
                        key={hive.id}
                        hive={hive}
                        latest={hive._latest}
                        onClick={() => navigate(`/apiculteurs/${apiculteurId}/gestion/${hive.id}`)}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <HiveGrid
            hives={paginated}
            onHiveClick={(hive) => navigate(`/apiculteurs/${apiculteurId}/gestion/${hive.id}`)}
          />
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500 animate-pulse" />
            <span>Surveillance en direct</span>
            {lastUpdateLabel && <span className="text-slate-300">• Dernière mise à jour : {lastUpdateLabel}</span>}
          </div>
          <span>{filteredCount} ruche{filteredCount > 1 ? 's' : ''} dans le périmètre courant</span>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <PaginationBtn onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
              précédent
            </PaginationBtn>
            <p className="text-xs text-slate-400">page {page} / {totalPages}</p>
            <PaginationBtn onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
              suivant
            </PaginationBtn>
          </div>
        )}
      </section>

      {selectedHive && <HiveModal hive={selectedHive} onClose={closeHiveModal} />}
      <GestionHiveModal modal={modal} onClose={closeModal} onCreate={handleCreate} creating={creating} />
    </>
  );
};

export default HivesField;
