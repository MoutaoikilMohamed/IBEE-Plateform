import http from './client';

export const createFeedback = (data) =>
  http.post('/api/feedback', data).then((r) => r.data);

export const getFeedbackStats = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.dateFrom) params.set('date_from', filters.dateFrom);
  if (filters.dateTo) params.set('date_to', filters.dateTo);

  const query = params.toString();
  return http.get(`/api/feedback/stats${query ? `?${query}` : ''}`).then((r) => r.data);
};
