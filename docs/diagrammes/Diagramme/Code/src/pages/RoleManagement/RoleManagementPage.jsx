import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, PlusCircle, Pencil, Trash2, UserCircle2, ChevronRight } from 'lucide-react';
import { useUserList, useCreateUser, useUpdateUser, useDeleteUser } from '../../hooks/useUsers';
import { useApiculteurList } from '../../hooks/useApiculteurs';
import { resolveAssetUrl } from '../../api/apiculteurs';
import useScopeStore from '../../store/useScopeStore';
import UserFormModal   from '../Settings/components/UserFormModal';
import DeleteUserModal from '../Settings/components/DeleteUserModal';

const ROLE_LABEL = {
  superuser: 'Super admin',
  admin    : 'Admin',
  supervisor: 'Superviseur',
  technician: 'Technicien',
  user     : 'Utilisateur',
};

const RoleBadge = ({ role }) => {
  const colors = {
    superuser: 'text-purple-600 font-bold',
    admin    : 'text-amber-600 font-bold',
    supervisor: 'text-indigo-600 font-bold',
    technician: 'text-emerald-600 font-bold',
    user     : 'text-gray-700 font-semibold',
  };
  return (
    <span className={`text-sm capitalize ${colors[role] ?? 'text-gray-600'}`}>
      {ROLE_LABEL[role] ?? role}
    </span>
  );
};

const formatDate = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('fr-FR');
};

const formatEngagement = (lastLoginAt) => {
  if (!lastLoginAt) return '—';
  const minutes = Math.max(0, Math.round((Date.now() - new Date(lastLoginAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}j`;
};

const RoleManagementPage = () => {
  const navigate = useNavigate();
  const setScopedApiculteur = useScopeStore((s) => s.setScopedApiculteur);

  const { data: users       = [], isLoading: usersLoading } = useUserList();
  const { data: apiculteurs = [], isLoading: apisLoading  } = useApiculteurList();

  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const deleteMutation = useDeleteUser();

  const [search,     setSearch]    = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [modal,      setModal]     = useState(null);   // 'add' | 'edit' | 'delete'
  const [targetUser, setTargetUser] = useState(null);

  const openAdd    = ()     => { setTargetUser(null); setModal('add');    };
  const openEdit   = (user) => { setTargetUser(user); setModal('edit');   };
  const openDelete = (user) => { setTargetUser(user); setModal('delete'); };
  const close      = ()     => { setModal(null); setTargetUser(null);     };

  // `data` comes straight from the modal form — it already contains apiculteur_id
  const handleCreate = (data, profilePhotoFile) =>
    createMutation.mutateAsync({ data, profilePhotoFile });

  const handleUpdate = (data, profilePhotoFile) =>
    updateMutation.mutateAsync({ id: targetUser.id, data, profilePhotoFile });

  const handleDelete = () =>
    deleteMutation.mutate(targetUser.id, { onSuccess: close });

  const handleViewDetails = (apiculteur) => {
    if (!apiculteur?.id) return;
    setScopedApiculteur({ id: apiculteur.id, company_name: apiculteur.company_name });
    navigate(`/apiculteurs/${apiculteur.id}/dashboard`);
  };

  // Group users by apiculteur_id; superusers (apiculteur_id = null) → __platform__
  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = users.filter(u => {
      const matchSearch = !q || u.email?.toLowerCase().includes(q) || u.full_name?.toLowerCase().includes(q);
      const matchRole   = !roleFilter || u.role === roleFilter;
      return matchSearch && matchRole;
    });

    const groups = {};
    apiculteurs.forEach(a => { groups[a.id] = { apiculteur: a, users: [] }; });
    groups['__platform__'] = { apiculteur: null, users: [] };

    filtered.forEach(u => {
      const key = u.apiculteur_id ?? '__platform__';
      if (!groups[key]) groups[key] = { apiculteur: null, users: [] };
      groups[key].users.push(u);
    });

    // Keep non-empty groups + all known apiculteurs (so empty coops stay visible)
    return Object.values(groups).filter(g => g.users.length > 0 || g.apiculteur !== null);
  }, [users, apiculteurs, search, roleFilter]);

  const isLoading = usersLoading || apisLoading;

  return (
    <div className="relative min-h-full overflow-hidden bg-[#FDFAF4]">
      <div className="relative z-10 px-8 py-7">

        {/* Header */}
        <div className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Gestion des rôles</h1>
            <p className="text-sm text-gray-400 mt-1">Gérez les accès et les rôles de l'équipe.</p>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="relative w-72">
              <Search className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                placeholder="Entreprise/User/mail..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-11 w-full rounded-xl border border-gray-100 bg-white pl-4 pr-11 text-sm
                           text-gray-700 outline-none transition focus:border-amber-400"
              />
            </div>
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              className="h-11 w-32 rounded-lg border border-gray-100 bg-white px-4 text-sm
                         text-gray-700 outline-none transition focus:border-amber-400"
            >
              <option value="">Rôle</option>
              <option value="superuser">Super admin</option>
              <option value="admin">Admin</option>
              <option value="supervisor">Superviseur</option>
              <option value="technician">Technicien</option>
              <option value="user">Utilisateur</option>
            </select>
          </div>

          <button
            onClick={openAdd}
            className="flex h-11 items-center gap-2 rounded-lg bg-amber-500 px-5
                       text-sm font-semibold text-white transition-colors hover:bg-amber-600"
          >
            <PlusCircle className="w-4 h-4" />
            Ajouter un Compte
          </button>
        </div>

        {/* Table header */}
        <div className="mb-5 grid grid-cols-[2fr_1fr_1fr_1fr_1fr_120px] gap-4 rounded-t-sm bg-gray-100 px-10 py-3
                        text-center text-[11px] font-semibold text-gray-400">
          <span>Utilisateurs</span>
          <span>Rôle</span>
          <span>Date de création</span>
          <span>Connexion</span>
          <span>Engagement</span>
          <span>Actions</span>
        </div>

        {/* Groups */}
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="mb-6 h-32 animate-pulse rounded-2xl bg-gray-100" />
          ))
        ) : grouped.length === 0 ? (
          <div className="text-center py-16 text-gray-400 text-sm">
            Aucun utilisateur trouvé.
          </div>
        ) : (
          grouped.map((group) => {
            if (!group.apiculteur && group.users.length === 0) return null;
            const a = group.apiculteur;

            return (
              <div key={a?.id ?? '__platform__'} className="mb-7 rounded-2xl bg-gray-50 p-3 shadow-sm">
                {/* Group header */}
                <div className="flex items-center justify-between px-2 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white">
                      <UserCircle2 className="w-5 h-5 text-gray-400" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900">
                        {a ? a.company_name : 'AGRI4.0 — Superutilisateurs'}
                      </p>
                      <p className="text-xs text-gray-400">{a?.email ?? ''}</p>
                    </div>
                  </div>
                  {a && (
                    <button
                      type="button"
                      onClick={() => handleViewDetails(a)}
                      className="flex h-10 items-center gap-1 rounded-lg bg-white px-4 text-xs text-gray-700
                                 shadow-sm transition-colors hover:text-amber-600"
                    >
                      Détails
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Users in group */}
                <div className="overflow-hidden rounded-xl bg-white">
                  {group.users.length === 0 ? (
                    <div className="px-6 py-4 text-sm text-gray-300 italic">
                      Aucun utilisateur dans cette coopérative.
                    </div>
                  ) : (
                    group.users.map(user => (
                      <div key={user.id}
                        className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_120px] gap-4
                                   items-center px-8 py-4 text-center transition-colors hover:bg-gray-50">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-100 bg-gray-50">
                            {user.profile_photo_url ? (
                              <img
                                src={resolveAssetUrl(user.profile_photo_url)}
                                alt={user.full_name || user.email}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <UserCircle2 className="w-5 h-5 text-gray-400" />
                            )}
                          </div>
                          <div className="text-left">
                            <p className="text-sm font-medium text-gray-800">
                              {user.full_name || 'User name'}
                            </p>
                            <p className="text-xs text-gray-400">{user.email}</p>
                          </div>
                        </div>

                        <RoleBadge role={user.role} />

                        <span className="text-sm text-gray-500">
                          {formatDate(user.created_at)}
                        </span>

                        <span className={`text-sm font-semibold
                          ${(user.login_count ?? 0) > 0 ? 'text-green-500' : 'text-gray-300'}`}>
                          {user.login_count ?? 0}
                        </span>

                        <span className="text-sm font-semibold text-green-500">
                          {formatEngagement(user.last_login_at)}
                        </span>

                        <div className="flex items-center justify-center gap-8">
                          <button onClick={() => openEdit(user)}
                            className="text-gray-700 hover:text-amber-600 transition-colors">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => openDelete(user)}
                            className="text-red-400 hover:text-red-600 transition-colors">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modals */}
      {(modal === 'add' || modal === 'edit') && (
        <UserFormModal
          user         = {modal === 'edit' ? targetUser : null}
          onClose      = {close}
          onSubmit     = {modal === 'add' ? handleCreate : handleUpdate}
          onDelete     = {openDelete}
          isSubmitting = {modal === 'add' ? createMutation.isPending : updateMutation.isPending}
          error        = {modal === 'add' ? createMutation.error    : updateMutation.error}
          allowedRoles = {['user', 'technician', 'supervisor', 'admin', 'superuser']}
          apiculteurs  = {apiculteurs}
        />
      )}
      {modal === 'delete' && (
        <DeleteUserModal
          user         = {targetUser}
          onClose      = {close}
          onConfirm    = {handleDelete}
          isSubmitting = {deleteMutation.isPending}
        />
      )}
    </div>
  );
};

export default RoleManagementPage;
