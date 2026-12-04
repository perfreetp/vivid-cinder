import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: api.meta });
}

export function useAssignments() {
  return useQuery({ queryKey: ['assignments'], queryFn: api.listAssignments });
}

export function useAssignmentMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['assignments'] });

  const create = useMutation({ mutationFn: api.createAssignment, onSuccess: invalidate });
  const update = useMutation({
    mutationFn: ({ id, data }) => api.updateAssignment(id, data),
    onSuccess: invalidate,
  });
  const remove = useMutation({ mutationFn: api.deleteAssignment, onSuccess: invalidate });

  return { create, update, remove };
}

export function useDraft(key, enabled) {
  return useQuery({
    queryKey: ['draft', key],
    queryFn: () => api.getDraft(key),
    enabled: !!enabled,
    retry: false,
    staleTime: Infinity,
  });
}

export function useDraftMutation(key) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => (data === null ? api.clearDraft(key) : api.saveDraft(key, data)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['draft', key] }),
  });
}
