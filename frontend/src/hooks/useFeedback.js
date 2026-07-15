import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFeedback, getFeedbackStats } from '../api/feedback';

const FEEDBACK_KEY = 'support-feedback';

export const useFeedbackStats = (filters = {}) =>
  useQuery({
    queryKey: [FEEDBACK_KEY, 'stats', filters],
    queryFn: () => getFeedbackStats(filters),
    staleTime: 30_000,
  });

export const useCreateFeedback = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createFeedback,
    onSuccess: () => qc.invalidateQueries({ queryKey: [FEEDBACK_KEY] }),
  });
};
