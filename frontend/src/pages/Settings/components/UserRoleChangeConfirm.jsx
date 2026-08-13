import React from 'react';
import UserConfirmDialog from './UserConfirmDialog';

const ROLE_LABELS = {
  user: 'Utilisateur',
  supervisor: 'Superviseur',
  admin: 'Admin',
  superuser: 'Super Admin',
};

const UserRoleChangeConfirm = ({ role, onCancel, onConfirm, isSubmitting }) => (
  <UserConfirmDialog
    title="Confirmation de changement de rôle"
    body={
      <>
        Êtes-vous sûr de vouloir passer cet utilisateur au rôle de <strong>“{ROLE_LABELS[role] ?? role}”</strong>
        <br />
        <span className="text-xs text-gray-300">
          Ce compte n'aura plus accès aux outils d'administration ni aux statistiques globales du système
        </span>
      </>
    }
    cancelLabel="Annuler"
    confirmLabel="Confirmer le changement"
    onCancel={onCancel}
    onConfirm={onConfirm}
    isSubmitting={isSubmitting}
  />
);

export default UserRoleChangeConfirm;
