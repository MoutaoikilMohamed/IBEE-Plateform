// frontend/src/hooks/useMessages.js
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getMessages, sendMessage } from '../api/messages' // Ces fonctions appellent votre backend

export function useMessages(discussionId) {
  return useQuery({
    // La "queryKey" permet à TanStack Query de se souvenir de ces données
    queryKey: ['messages', discussionId],
    // La "queryFn" est la fonction qui va chercher les données au serveur
    queryFn: () => getMessages(discussionId),
    enabled: !!discussionId,
    // Rafraîchit automatiquement toutes les 5 secondes pour simuler le temps réel
    refetchInterval: 5000,
  })
}

export function useSendMessage() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: sendMessage,
    // Une fois le message envoyé avec succès :
    onSuccess: (newMessage) => {
      // 1. On "invalide" la liste des messages pour forcer un rechargement
      qc.invalidateQueries({ queryKey: ['messages', newMessage.discussion_id] })
    },
  })
}
