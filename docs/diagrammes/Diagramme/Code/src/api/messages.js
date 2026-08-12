// frontend/src/api/messages.js
import http from './client'

// Récupérer tous les messages d'une discussion
export const getMessages = (discussionId) =>
  http.get(`/api/discussions/${discussionId}/messages`).then(r => r.data)

export const getMessageDiscussions = () =>
  http.get('/api/discussions').then(r => r.data)

// Envoyer un nouveau message
export const sendMessage = (data) =>
  http.post('/api/messages', data).then(r => r.data)

export const deleteDiscussion = (discussionId) =>
  http.delete(`/api/discussions/${discussionId}`).then(r => r.data)

export const getDiscussionWsUrl = (discussionId) => {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const wsBase = apiUrl.replace(/^http/, 'ws')
  const token = localStorage.getItem('access_token')
  const params = new URLSearchParams({ token: token || '' })
  return `${wsBase}/api/ws/discussions/${discussionId}?${params.toString()}`
}

export const getDiscussionsOverviewWsUrl = () => {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const wsBase = apiUrl.replace(/^http/, 'ws')
  const token = localStorage.getItem('access_token')
  const params = new URLSearchParams({ token: token || '' })
  return `${wsBase}/api/ws/discussions?${params.toString()}`
}
