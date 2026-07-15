// frontend/src/hooks/useMessages.js
import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  deleteDiscussion,
  getDiscussionWsUrl,
  getDiscussionsOverviewWsUrl,
  getMessageDiscussions,
  getMessages,
  sendMessage,
} from '../api/messages'

// Hook pour lire les messages
export function useMessages(discussionId) {
  return useQuery({
    queryKey: ['messages', discussionId],
    queryFn: () => getMessages(discussionId),
    enabled: !!discussionId,
  })
}

export function useMessageDiscussions() {
  return useQuery({
    queryKey: ['message-discussions'],
    queryFn: getMessageDiscussions,
  })
}

export function useDiscussionSocket(discussionId) {
  const qc = useQueryClient()

  useEffect(() => {
    if (!discussionId) return undefined
    const token = localStorage.getItem('access_token')
    if (!token) return undefined

    const socket = new WebSocket(getDiscussionWsUrl(discussionId))

    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data)
      if (payload.type === 'discussion_deleted') {
        qc.setQueryData(['messages', discussionId], [])
        qc.invalidateQueries({ queryKey: ['message-discussions'] })
        return
      }
      if (payload.type !== 'message') return

      qc.setQueryData(['messages', discussionId], (current = []) => {
        const exists = current.some((message) => message.id === payload.message.id)
        return exists ? current : [...current, payload.message]
      })
    }

    return () => socket.close()
  }, [discussionId, qc])
}

export function useDiscussionsOverviewSocket(enabled = true) {
  const qc = useQueryClient()

  useEffect(() => {
    if (!enabled) return undefined
    const token = localStorage.getItem('access_token')
    if (!token) return undefined

    const socket = new WebSocket(getDiscussionsOverviewWsUrl())
    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data)
      if (payload.type === 'discussion_deleted') {
        qc.removeQueries({ queryKey: ['messages', payload.discussion_id] })
      }
      qc.invalidateQueries({ queryKey: ['message-discussions'] })
    }

    return () => socket.close()
  }, [enabled, qc])
}

// Hook pour envoyer un message
export function useSendMessage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: sendMessage,
    onSuccess: (_, variables) => {
      // Invalide le cache pour recharger automatiquement les messages
      qc.invalidateQueries({ queryKey: ['messages', variables.discussion_id] })
    },
  })
}

export function useDeleteDiscussion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: deleteDiscussion,
    onSuccess: (_, discussionId) => {
      qc.removeQueries({ queryKey: ['messages', discussionId] })
      qc.invalidateQueries({ queryKey: ['message-discussions'] })
    },
  })
}
