import React from 'react';
import { X } from 'lucide-react';

const LogoutConfirmModal = ({ isOpen, onCancel, onConfirm, roleLabel = 'Super Admin' }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Rester connecté"
        onClick={onCancel}
        className="absolute inset-0 bg-white/55 backdrop-blur-[5px]"
      />

      <div className="relative w-full max-w-[360px] rounded-[26px] bg-white px-8 py-9 text-center shadow-2xl">
        <button
          type="button"
          onClick={onCancel}
          className="absolute right-5 top-5 text-gray-400 transition-colors hover:text-gray-600"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="text-xl font-bold text-gray-900">Prêt à nous quitter</h2>
        <p className="mx-auto mt-7 max-w-[250px] text-sm leading-5 text-gray-600">
          Souhaitez-vous vraiment fermer votre session {roleLabel}
        </p>

        <div className="mt-8 grid grid-cols-2 gap-10">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-lg bg-gray-400 px-4 text-xs font-semibold text-white transition-colors hover:bg-gray-500"
          >
            Rester connecté
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-9 rounded-lg bg-red-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-600"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    </div>
  );
};

export default LogoutConfirmModal;
