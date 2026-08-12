// pages/Settings/components/SaveSuccessModal.jsx
import React from 'react'
import { X, Check } from 'lucide-react'

const SaveSuccessModal = ({ isOpen, onClose }) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[60] animate-fade-in">
      <div className="bg-white rounded-[32px] p-8 max-w-sm w-full shadow-2xl relative border border-gray-100 mx-4">

        <button onClick={onClose} className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center mt-4 mb-4">
          {/* Cercle Vert avec Icône de validation */}
          <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center text-white mb-4 shadow-sm">
            <Check className="w-10 h-10 stroke-[3]" />
          </div>

          <h3 className="text-2xl font-black text-gray-800 tracking-wider mb-6">
            SUCCÈS
          </h3>

          <p className="text-sm text-gray-600 font-medium">
            Modification enregistrée.
          </p>
        </div>

      </div>
    </div>
  )
}

export default SaveSuccessModal
