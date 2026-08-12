// frontend/src/pages/Settings/components/ResolveConfirmModal.jsx
import React from 'react'
import { X } from 'lucide-react'

const ResolveConfirmModal = ({ isOpen, onClose, onConfirm }) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[60] animate-fade-in">
      <div className="bg-white rounded-[32px] p-8 max-w-lg w-full shadow-2xl relative border border-gray-100 mx-4">

        {/* Bouton Fermer */}
        <button
          onClick={onClose}
          className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
        >
          <X className="w-6 h-6" />
        </button>

        {/* Contenu */}
        <div className="text-center mt-4">
          <h3 className="text-2xl font-bold text-gray-800 mb-6">Problème résolu ?</h3>
          <p className="text-base text-gray-700 leading-relaxed max-w-sm mx-auto mb-8">
            Souhaitez-vous fermer ce ticket de support ?<br />
            Vous pourrez toujours ouvrir une nouvelle demande si un autre souci survient
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-4 sm:gap-6 justify-center">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 max-w-[160px] h-12 bg-slate-400/60 hover:bg-slate-400/80 text-white font-medium rounded-xl transition-colors text-sm"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 max-w-[160px] h-12 bg-green-600 hover:bg-green-700 text-white font-medium rounded-xl transition-colors text-sm"
          >
            Confirmer
          </button>
        </div>

      </div>
    </div>
  )
}

export default ResolveConfirmModal
