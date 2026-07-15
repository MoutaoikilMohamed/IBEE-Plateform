// frontend/src/pages/Settings/components/SupportCard.jsx
import React, { useState, useRef, useEffect } from 'react'
import { X, Plus, Send, User, Image, FileText, MapPin } from 'lucide-react'
import { useDiscussionSocket, useMessages, useSendMessage } from '../../../hooks/useMessages'
import { useCreateFeedback } from '../../../hooks/useFeedback'
import useAuthStore from '../../../store/useAuthStore'

// Imports des nouvelles fenêtres de workflow
import ResolveConfirmModal from './ResolveConfirmModal'
import FeedbackModal from './FeedbackModal'

const formatMessageTime = (value) => {
  if (!value) return ''
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

const SupportCard = ({ onClose, discussionId }) => {
  const [message, setMessage] = useState('')
  const [discussionStarted, setDiscussionStarted] = useState(false)
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false)

  // États de contrôle des nouvelles fenêtres
  const [isResolveOpen, setIsResolveOpen] = useState(false)
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)

  const menuRef = useRef(null)
  const fileInputRef = useRef(null)
  const messagesEndRef = useRef(null)
  const user = useAuthStore((state) => state.user)
  const activeDiscussionId = discussionId ?? user?.id

  const { data: messages = [] } = useMessages(activeDiscussionId)
  const { mutate: sendMessage } = useSendMessage()
  const { mutate: createFeedback, isPending: isFeedbackSubmitting } = useCreateFeedback()
  useDiscussionSocket(activeDiscussionId)

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowAttachmentMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (messages.length > 0) setDiscussionStarted(true)
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSendMessage = (e) => {
    e.preventDefault()
    if (!message.trim()) return
    sendMessage({ discussion_id: activeDiscussionId, content: message })
    setMessage('')
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      sendMessage({
        discussion_id: activeDiscussionId,
        content: file.name,
        attachment_type: file.type.startsWith('image/') ? 'image' : 'document',
        attachment_url: reader.result,
      })
      setShowAttachmentMenu(false)
      event.target.value = ''
    }
    reader.readAsDataURL(file)
  }

  const handleShareLocation = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((position) => {
      sendMessage({
        discussion_id: activeDiscussionId,
        content: 'Localisation partagée',
        attachment_type: 'location',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      })
      setShowAttachmentMenu(false)
    })
  }

  // Étape 1 : Confirmation du statut résolu
  const handleConfirmResolve = () => {
    setIsResolveOpen(false)
    setIsFeedbackOpen(true) // Ouvre directement le formulaire d'évaluation
  }

  // Étape 2 : Envoi final de l'évaluation
  const handleFeedbackSubmit = (data) => {
    createFeedback(
      { ...data, discussion_id: activeDiscussionId },
      {
        onSuccess: () => {
          setIsFeedbackOpen(false)
          if (onClose) onClose()
        },
      },
    )
  }

  return (
    <div className="w-full max-w-4xl bg-white rounded-[32px] shadow-2xl border border-gray-100 flex flex-col overflow-hidden h-[80vh]">

      {/* ── Header ── */}
      <div className="px-8 py-5 border-b border-gray-50 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-400">
            <User className="w-5 h-5" />
          </div>
          <span className="font-bold text-gray-900 text-base">Support IBEE</span>
        </div>

        <div className="flex items-center gap-4">
          {/* Actionneur de la Fenêtre 1 */}
          <button
            type="button"
            onClick={() => setIsResolveOpen(true)}
            className="px-4 py-2 bg-white border border-gray-100 rounded-xl text-xs font-medium text-gray-400 hover:bg-gray-50 transition-colors"
          >
            Le problème a été résolu
          </button>

          {onClose && (
            <button onClick={onClose} className="text-gray-300 hover:text-gray-500 transition-colors">
              <X className="w-6 h-6" />
            </button>
          )}
        </div>
      </div>

      {/* ── Zone Centrale ── */}
      <div className="flex-1 bg-white p-8 flex flex-col relative overflow-y-auto">
        {!discussionStarted ? (
          <div className="w-full h-full flex items-center justify-center">
            <button
              type="button"
              onClick={() => setDiscussionStarted(true)}
              className="px-12 py-4 bg-white border border-gray-100 shadow-sm hover:shadow-md rounded-2xl text-sm font-semibold text-gray-900 transition-all"
            >
              Démarrer la discussion
            </button>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col gap-4">
            <div className="flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
              {messages.map((msg) => {
                const isMe = msg.sender_type === 'user'
                return (
                  <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-sm ${
                      isMe ? 'bg-amber-500 text-white rounded-tr-none' : 'bg-gray-100 text-gray-800 rounded-tl-none'
                    }`}>
                      {msg.attachment_type === 'image' && msg.attachment_url && (
                        <img src={msg.attachment_url} alt={msg.content || 'Image'} className="mb-2 max-h-48 rounded-xl object-cover" />
                      )}
                      {msg.attachment_type === 'document' && msg.attachment_url && (
                        <a href={msg.attachment_url} download={msg.content || 'document'} className="block mb-1 underline">
                          {msg.content || 'Document joint'}
                        </a>
                      )}
                      {msg.attachment_type === 'location' && msg.latitude && msg.longitude && (
                        <a
                          href={`https://www.google.com/maps?q=${msg.latitude},${msg.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="block mb-1 underline"
                        >
                          Voir la localisation
                        </a>
                      )}
                      {msg.content && msg.attachment_type !== 'document' ? msg.content : null}
                      <div className={`mt-1 text-[10px] ${isMe ? 'text-white/70' : 'text-gray-400'}`}>
                        {formatMessageTime(msg.created_at)}
                      </div>
                    </div>
                  </div>
                )
              })}
              <div ref={messagesEndRef} />
            </div>
          </div>
        )}
      </div>

      {/* ── Footer ── */}
      <div className="px-8 py-5 bg-gray-50/50 border-t border-gray-50 flex-shrink-0 relative">
        {showAttachmentMenu && (
          <div ref={menuRef} className="absolute bottom-20 left-12 bg-gray-500/90 text-white rounded-2xl p-4 flex flex-col gap-4 shadow-xl z-30 min-w-[180px] backdrop-blur-sm">
            <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center gap-3 text-sm font-medium hover:opacity-80 transition-opacity text-left w-full"><span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-sm"><Image className="w-4 h-4" /></span><span>Images</span></button>
            <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center gap-3 text-sm font-medium hover:opacity-80 transition-opacity text-left w-full"><span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-sm"><FileText className="w-4 h-4" /></span><span>Document</span></button>
            <button type="button" onClick={handleShareLocation} className="flex items-center gap-3 text-sm font-medium hover:opacity-80 transition-opacity text-left w-full"><span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-sm"><MapPin className="w-4 h-4" /></span><span>Localisation</span></button>
          </div>
        )}
        <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

        <form onSubmit={handleSendMessage} className="flex items-center gap-4 bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm relative z-15">
          <button
            type="button"
            disabled={!discussionStarted}
            onClick={() => setShowAttachmentMenu(!showAttachmentMenu)}
            className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0 disabled:cursor-not-allowed"
          >
            {showAttachmentMenu ? <X className="w-5 h-5 text-gray-600" /> : <Plus className="w-5 h-5" />}
          </button>

          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Message..."
            disabled={!discussionStarted}
            className="flex-1 text-sm bg-transparent border-none outline-none text-gray-700 placeholder:text-gray-300 disabled:cursor-not-allowed"
          />

          <button
            type="submit"
            disabled={!message.trim() || !discussionStarted}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0
              ${message.trim() && discussionStarted ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-gray-50 text-gray-300'}`}
          >
            <Send className="w-4 h-4 transform rotate-[-45deg] translate-x-[1px] -translate-y-[1px]" />
          </button>
        </form>
      </div>

      {/* Modals de workflow de fermeture rattachées */}
      <ResolveConfirmModal
        isOpen={isResolveOpen}
        onClose={() => setIsResolveOpen(false)}
        onConfirm={handleConfirmResolve}
      />

      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        onSubmit={handleFeedbackSubmit}
        isSubmitting={isFeedbackSubmitting}
      />

    </div>
  )
}

export default SupportCard
