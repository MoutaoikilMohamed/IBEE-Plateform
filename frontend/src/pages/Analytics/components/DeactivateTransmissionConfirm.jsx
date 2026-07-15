import React from 'react'
import { X } from 'lucide-react'

const DeactivateTransmissionConfirm = ({ isOpen, onClose, onConfirm, isSubmitting = false }) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 backdrop-blur-[2px] px-4">
      <div className="relative w-full max-w-[320px] rounded-[28px] bg-white px-7 pb-7 pt-12 text-center shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute right-5 top-5 text-gray-400 transition hover:text-gray-600 disabled:opacity-50"
          aria-label="Fermer"
        >
          <X className="h-5 w-5" />
        </button>

        <h3 className="mx-auto max-w-[250px] text-lg font-semibold leading-snug text-gray-950">
          Désactiver la transmission des données
        </h3>

        <p className="mx-auto mt-5 max-w-[260px] text-xs leading-relaxed text-gray-300">
          Si désactivé, l'utilisateur ne pourra plus voir les graphiques ni recevoir d'alertes pour cette ruche.
        </p>

        <div className="mt-8 flex items-center justify-center gap-10">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-9 w-24 rounded-lg bg-slate-400 text-[11px] font-medium text-white transition hover:bg-slate-500 disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="h-9 w-24 rounded-lg bg-green-600 text-[11px] font-medium text-white transition hover:bg-green-700 disabled:opacity-50"
          >
            Valider
          </button>
        </div>
      </div>
    </div>
  )
}

export default DeactivateTransmissionConfirm
