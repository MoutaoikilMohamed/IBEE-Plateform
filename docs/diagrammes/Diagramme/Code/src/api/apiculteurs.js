// src/api/apiculteurs
import http from './client';

export const getApiculteurs   = ()           => http.get('/api/apiculteurs').then(r => r.data);
export const getApiculteur    = (id)         => http.get(`/api/apiculteurs/${id}`).then(r => r.data);
export const createApiculteur = (data)       => http.post('/api/apiculteurs', data).then(r => r.data);
export const updateApiculteur = (id, data)   => http.patch(`/api/apiculteurs/${id}`, data).then(r => r.data);
export const deleteApiculteur = (id)         => http.delete(`/api/apiculteurs/${id}`);

export const uploadApiculteurProfilePicture = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return http.post('/api/apiculteur-profile-pictures', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }).then(r => r.data);
};

export const resolveAssetUrl = (url) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
  return `${baseURL.replace(/\/$/, '')}${url.startsWith('/') ? url : `/${url}`}`;
};

// Scoped to one apiculteur's data
export const getApiculteurHives         = (id) => http.get(`/api/apiculteurs/${id}/hives`).then(r => r.data);
export const getApiculteurNotifications = (id) => http.get(`/api/apiculteurs/${id}/notifications`).then(r => r.data);
