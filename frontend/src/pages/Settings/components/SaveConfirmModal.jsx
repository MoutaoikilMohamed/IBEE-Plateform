// pages/Settings/components/SaveConfirmModal.jsx
import React from 'react'
import { X } from 'lucide-react'

const SaveConfirmModal = ({ isOpen, onClose, onConfirm, roleLabel }) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[60] animate-fade-in">
      <div className="bg-white rounded-[32px] p-8 max-w-md w-full shadow-2xl relative border border-gray-100 mx-4">

        <button onClick={onClose} className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-6 h-6" />
        </button>

        <div className="text-center mt-4">
          <h3 className="text-2xl font-bold text-gray-800 mb-6">Confirmer la modification</h3>
          <p className="text-sm text-gray-600 leading-relaxed max-w-xs mx-auto mb-8">
            Voulez-vous appliquer les nouveaux réglages à votre compte {roleLabel} ?
          </p>
        </div>

        <div className="flex gap-4 justify-center">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 max-w-[140px] h-11 bg-slate-400/60 hover:bg-slate-400/80 text-white font-medium rounded-xl transition-colors text-sm"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 max-w-[140px] h-11 bg-green-600 hover:bg-green-700 text-white font-medium rounded-xl transition-colors text-sm"
          >
            Confirmer
          </button>
        </div>

      </div>
    </div>
  )
}

export default SaveConfirmModal
