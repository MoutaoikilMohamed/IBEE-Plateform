import { useCallback, useEffect, useState } from "react";
import * as api from "../../api/incidentCoordination";

export function useSupervisorCoordination() {
  const [state, setState] = useState({ anomalies: [], incidents: [], loading: true, error: null, pending: null });
  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const [anomalies, incidents] = await Promise.all([api.getSupervisorAnomalies(), api.getSupervisorIncidents()]);
      setState({ anomalies: anomalies.items || [], incidents: incidents.items || [], loading: false, error: null, pending: null });
    } catch (error) {
      setState((current) => ({ ...current, loading: false, error: error.response?.data?.detail || "Impossible de charger la coordination." }));
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const run = useCallback(async (label, action) => {
    setState((current) => ({ ...current, pending: label, error: null }));
    try { const result = await action(); await refresh(); return result; }
    catch (error) { setState((current) => ({ ...current, pending: null, error: error.response?.data?.detail?.message || error.response?.data?.detail || "Action impossible." })); throw error; }
  }, [refresh]);
  return { ...state, refresh, run };
}

export function useFarmerVerifications() {
  const [state, setState] = useState({ items: [], loading: true, error: null, pending: null });
  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }));
    try { const payload = await api.getMyLocalVerifications(); setState({ items: payload.items || [], loading: false, error: null, pending: null }); }
    catch (error) { setState((current) => ({ ...current, loading: false, error: error.response?.data?.detail || "Impossible de charger les demandes." })); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const run = useCallback(async (label, action) => {
    setState((current) => ({ ...current, pending: label, error: null }));
    try { const result = await action(); await refresh(); return result; }
    catch (error) { setState((current) => ({ ...current, pending: null, error: error.response?.data?.detail || "Action impossible." })); throw error; }
  }, [refresh]);
  return { ...state, refresh, run };
}
