import React, { useEffect, useRef, useState } from 'react'
import { FileText, Image, MapPin, Plus, Send, Trash2, UserRound, X } from 'lucide-react'
import {
  useDeleteDiscussion,
  useDiscussionSocket,
  useDiscussionsOverviewSocket,
  useMessageDiscussions,
  useMessages,
  useSendMessage,
} from '../../../hooks/useMessages'

const formatMessageDate = (value) => {
  if (!value) return ''
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

const MessageBubble = ({ message }) => {
  const isSupport = message.sender_type === 'support'

  return (
    <div className={`flex ${isSupport ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
        isSupport
          ? 'bg-blue-600 text-white rounded-tr-none'
          : 'bg-white text-gray-700 border border-gray-100 rounded-tl-none'
      }`}>
        {message.attachment_type === 'image' && message.attachment_url && (
          <img src={message.attachment_url} alt={message.content || 'Image'} className="mb-2 max-h-44 rounded-xl object-cover" />
        )}

        {message.attachment_type === 'document' && message.attachment_url && (
          <a href={message.attachment_url} download={message.content || 'document'} className="block underline">
            {message.content || 'Document joint'}
          </a>
        )}

        {message.attachment_type === 'location' && message.latitude && message.longitude && (
          <a
            href={`https://www.google.com/maps?q=${message.latitude},${message.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            <MapPin className="w-3.5 h-3.5" /> Voir la localisation
          </a>
        )}

        {message.content && message.attachment_type !== 'document' ? <p>{message.content}</p> : null}
        <div className={`mt-1 text-[10px] ${isSupport ? 'text-white/70' : 'text-gray-400'}`}>
          {formatMessageDate(message.created_at)}
        </div>
      </div>
    </div>
  )
}

const SupportLiveChat = () => {
  const [discussionId, setDiscussionId] = useState(null)
  const [draft, setDraft] = useState('')
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false)
  const endRef = useRef(null)
  const fileInputRef = useRef(null)
  const menuRef = useRef(null)

  const { data: discussions = [] } = useMessageDiscussions()
  const { data: messages = [], isLoading } = useMessages(discussionId)
  const { mutate: sendMessage, isPending } = useSendMessage()
  const { mutate: deleteDiscussion, isPending: isDeleting } = useDeleteDiscussion()
  useDiscussionSocket(discussionId)
  useDiscussionsOverviewSocket(true)

  useEffect(() => {
    if (!discussionId && discussions.length > 0) {
      setDiscussionId(discussions[0].discussion_id)
    }
  }, [discussionId, discussions])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowAttachmentMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!draft.trim() || !discussionId) return
    sendMessage({ discussion_id: discussionId, content: draft }, { onSuccess: () => setDraft('') })
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]
    if (!file || !discussionId) return

    const reader = new FileReader()
    reader.onload = () => {
      sendMessage({
        discussion_id: discussionId,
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
    if (!navigator.geolocation || !discussionId) return
    navigator.geolocation.getCurrentPosition((position) => {
      sendMessage({
        discussion_id: discussionId,
        content: 'Localisation partagée',
        attachment_type: 'location',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      })
      setShowAttachmentMenu(false)
    })
  }

  const handleDeleteDiscussion = () => {
    if (!discussionId) return
    const confirmed = window.confirm('Supprimer définitivement cette discussion ?')
    if (!confirmed) return

    const currentIndex = discussions.findIndex((item) => item.discussion_id === discussionId)
    const nextDiscussion = discussions[currentIndex + 1] || discussions[currentIndex - 1]
    deleteDiscussion(discussionId, {
      onSuccess: () => setDiscussionId(nextDiscussion?.discussion_id ?? null),
    })
  }

  const selectedDiscussion = discussions.find((item) => item.discussion_id === discussionId)

  return (
    <section className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-gray-900">Messagerie temps réel</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {selectedDiscussion
              ? `${selectedDiscussion.user_email} · session #${selectedDiscussion.discussion_id}`
              : 'Réception et réponse directe aux apiculteurs/admins'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDeleteDiscussion}
          disabled={!discussionId || isDeleting}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-100 text-red-500 transition-colors hover:bg-red-50 disabled:opacity-40"
          title="Supprimer la discussion"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="grid min-h-80 grid-cols-[260px_1fr] bg-gray-50/70">
        <aside className="border-r border-gray-100 bg-white overflow-y-auto">
          {discussions.length === 0 ? (
            <div className="p-5 text-sm text-gray-400">Aucune session reçue.</div>
          ) : discussions.map((item) => (
            <button
              key={item.discussion_id}
              type="button"
              onClick={() => setDiscussionId(item.discussion_id)}
              className={`w-full px-4 py-3 text-left border-b border-gray-50 transition-colors ${
                item.discussion_id === discussionId ? 'bg-blue-50' : 'hover:bg-gray-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center">
                  <UserRound className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-gray-800 truncate">{item.user_email}</p>
                  <p className="text-[11px] text-gray-400">Session #{item.discussion_id}</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-gray-500 truncate">{item.last_message?.content || 'Piece jointe'}</p>
              <p className="mt-1 text-[10px] text-gray-400">{formatMessageDate(item.last_message?.created_at)}</p>
            </button>
          ))}
        </aside>

        <div className="h-80 p-5 overflow-y-auto flex flex-col gap-3">
          {isLoading ? (
            <p className="text-sm text-gray-400">Chargement des messages...</p>
          ) : messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-gray-400">
              Selectionnez une session ou attendez un nouveau message.
            </div>
          ) : (
            messages.map((message) => <MessageBubble key={message.id} message={message} />)
          )}
          <div ref={endRef} />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-gray-100 flex items-center gap-3 relative">
        {showAttachmentMenu && (
          <div ref={menuRef} className="absolute bottom-16 left-4 z-20 min-w-[180px] rounded-2xl bg-gray-900/90 p-3 text-white shadow-xl backdrop-blur-sm">
            <button type="button" onClick={() => fileInputRef.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><Image className="h-4 w-4" /></span>
              Image
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><FileText className="h-4 w-4" /></span>
              Document
            </button>
            <button type="button" onClick={handleShareLocation} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><MapPin className="h-4 w-4" /></span>
              Localisation
            </button>
          </div>
        )}

        <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

        <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center">
          <button
            type="button"
            onClick={() => setShowAttachmentMenu((current) => !current)}
            disabled={!discussionId}
            className="flex h-full w-full items-center justify-center disabled:opacity-40"
            title="Ajouter une pièce jointe"
          >
            {showAttachmentMenu ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          </button>
        </div>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Répondre au message..."
          disabled={!discussionId}
          className="flex-1 h-10 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-blue-300 disabled:bg-gray-50"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isPending || !discussionId}
          className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center disabled:opacity-40"
        >
          <Send className="w-4 h-4 -rotate-45" />
        </button>
      </form>
    </section>
  )
}

export default SupportLiveChat
