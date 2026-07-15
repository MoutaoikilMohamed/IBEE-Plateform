// pages/Gestion/hooks/useGestionHives.js
//
// Manages hive CRUD for a specific apiculteur.
// Fetches from /api/apiculteurs/:id/hives (scoped endpoint)
// and writes via /api/hives/* (standard CRUD).

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiculteurHives }          from '../../../api/apiculteurs';
import { createHive, updateHive, deleteHive, updateHiveThresholds } from '../../../api/hives';

export function useGestionHives(apiculteurId) {
  const qc = useQueryClient();
  const FIFTEEN_MIN = 15 * 60 * 1000
  
  // ── Fetch hives scoped to this apiculteur ─────────────────────────────────
  const { data: hives = [], isLoading, isError } = useQuery({
    queryKey       : ['apiculteur-hives', apiculteurId],
    queryFn        : () => getApiculteurHives(apiculteurId),
    enabled        : !!apiculteurId,
    staleTime      : FIFTEEN_MIN,
    refetchInterval: FIFTEEN_MIN,
  })

  // ── Modal state ───────────────────────────────────────────────────────────
  // modal: null | { type: 'create' } | { type: 'settings', hive } | { type: 'delete', hive }
  const [modal, setModal] = useState(null);

  const openCreate   = ()     => setModal({ type: 'create' });
  const openSettings = (hive) => setModal({ type: 'settings', hive });
  const openDelete   = (hive) => setModal({ type: 'delete',   hive });
  const closeModal   = ()     => setModal(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['apiculteur-hives', apiculteurId] });
    qc.invalidateQueries({ queryKey: ['hives'] });
  };

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: async (data) => {
      const { thresholds, ...hivePayload } = data;
      const hive = await createHive({ ...hivePayload, apiculteur_id: apiculteurId });
      if (thresholds && Object.keys(thresholds).length > 0) {
        await updateHiveThresholds(hive.id, thresholds);
      }
      return hive;
    },
    onSuccess : () => { invalidate(); closeModal(); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateHive(id, data),
    onSuccess : () => { invalidate(); closeModal(); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteHive(id),
    onSuccess : () => { invalidate(); closeModal(); },
  });

  const handleCreate = (data)       => createMutation.mutate(data);
  const handleUpdate = (id, data)   => updateMutation.mutate({ id, data });
  const handleDelete = (id)         => deleteMutation.mutate(id);

  return {
    hives,
    isLoading,
    modal,
    openCreate,
    openSettings,
    openDelete,
    closeModal,
    handleCreate,
    handleUpdate,
    handleDelete,
    creating : createMutation.isPending,
    updating : updateMutation.isPending,
    deleting : deleteMutation.isPending,
  };
}
