// frontend/src/pages/Settings/components/FeedbackModal.jsx
import React, { useState } from 'react'
import { X, MessageSquareText } from 'lucide-react'

const EMOJIS = ['😢', '🙁', '🙂', '😊', '🤩']

const FeedbackModal = ({ isOpen, onClose, onSubmit, isSubmitting = false }) => {
  const [rating, setRating] = useState(2) // Valeur par défaut (milieu)
  const [comment, setComment] = useState('')

  if (!isOpen) return null

  const handleSubmit = (e) => {
    e.preventDefault()
    if (onSubmit) {
      onSubmit({ rating, comment })
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[60] animate-fade-in">
      <div className="bg-white rounded-[32px] p-8 max-w-xl w-full shadow-2xl relative border border-gray-100 mx-4">

        {/* Header du Feedback */}
        <div className="flex items-center justify-between border-b border-gray-50 pb-4 mb-6">
          <div className="flex items-center gap-2 text-gray-800">
            <MessageSquareText className="w-5 h-5 text-gray-900" />
            <span className="font-semibold text-sm text-gray-500">Feedback</span>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col items-center">
          <h3 className="text-xl font-bold text-gray-900 text-center mb-1">
            Comment évaluez-vous notre assistance
          </h3>
          <p className="text-xs text-gray-400 text-center mb-8">
            Votre avis nous aide à mieux protéger vos ruches
          </p>

          {/* Émojis alignés */}
          <div className="flex justify-between w-full max-w-sm px-2 text-3xl mb-4">
            {EMOJIS.map((emoji, index) => (
              <span
                key={index}
                className={`transition-transform duration-200 ${rating === index ? 'scale-125' : 'opacity-40'}`}
              >
                {emoji}
              </span>
            ))}
          </div>

          {/* Curseur Linéaire */}
          <div className="w-full max-w-sm relative mb-8 flex items-center">
            {/* Barre de fond en pointillés/points fixes d'étapes */}
            <div className="absolute left-0 right-0 h-1.5 bg-gray-200 rounded-full flex justify-between px-1 pointer-events-none">
              {[0, 1, 2, 3, 4].map((step) => (
                <div key={step} className="w-2.5 h-2.5 -mt-[2px] rounded-full bg-gray-300" />
              ))}
            </div>

            <input
              type="range"
              min="0"
              max="4"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full h-1.5 appearance-none bg-transparent cursor-pointer relative z-10
                         accent-amber-500 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:h-6
                         [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-500"
            />
          </div>

          {/* Champ commentaire */}
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Ajouter un commentaire"
            rows={4}
            className="w-full bg-gray-50 border border-transparent focus:border-gray-100 rounded-2xl p-4 text-sm outline-none resize-none text-gray-700 placeholder:text-gray-400 mb-6"
          />

          {/* Bouton de soumission */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-12 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-xl text-sm transition-colors shadow-sm"
          >
            {isSubmitting ? 'Envoi...' : 'Soumettez maintenant'}
          </button>
        </form>

      </div>
    </div>
  )
}

export default FeedbackModal
