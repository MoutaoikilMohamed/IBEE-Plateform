import { useCallback, useEffect, useState } from "react";
import {
  acceptTechnicianIntervention,
  addTechnicianProgress,
  blockTechnicianIntervention,
  getTechnicianIntervention,
  listTechnicianInterventions,
  refuseTechnicianIntervention,
  resumeTechnicianIntervention,
  saveTechnicianDiagnosis,
  sendTechnicianInterventionMessage,
  startTechnicianIntervention,
  submitTechnicianReport,
} from "../../api/technicianInterventions";

const errorMessage = (error) => error?.response?.data?.detail || "Impossible de joindre l'espace interventions. Vérifiez que le backend est accessible.";

export default function useTechnicianInterventions() {
  const [items, setItems] = useState([]);
  const [details, setDetails] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await listTechnicianInterventions();
      setItems(response.items || []);
      setError("");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const loadDetail = useCallback(async (reference) => {
    if (!reference) return null;
    try {
      const response = await getTechnicianIntervention(reference);
      setDetails((current) => ({ ...current, [reference]: response }));
      return response;
    } catch (requestError) {
      setError(errorMessage(requestError));
      return null;
    }
  }, []);

  const apply = useCallback(async (reference, operation) => {
    setPendingAction(reference);
    try {
      const response = await operation(reference);
      setItems((current) => {
        const exists = current.some((item) => item.id === response.id);
        return exists ? current.map((item) => item.id === response.id ? response : item) : [response, ...current];
      });
      setDetails((current) => ({ ...current, [response.id]: response }));
      setError("");
      return response;
    } catch (requestError) {
      const message = errorMessage(requestError);
      setError(message);
      throw new Error(message);
    } finally {
      setPendingAction("");
    }
  }, []);

  return {
    items,
    details,
    loading,
    error,
    pendingAction,
    clearError: () => setError(""),
    refresh,
    loadDetail,
    accept: (reference) => apply(reference, acceptTechnicianIntervention),
    refuse: (reference, reason) => apply(reference, (id) => refuseTechnicianIntervention(id, reason)),
    start: (reference) => apply(reference, startTechnicianIntervention),
    saveDiagnosis: (reference, payload) => apply(reference, (id) => saveTechnicianDiagnosis(id, payload)),
    addProgress: (reference, message) => apply(reference, (id) => addTechnicianProgress(id, message)),
    block: (reference, reason) => apply(reference, (id) => blockTechnicianIntervention(id, reason)),
    resume: (reference) => apply(reference, resumeTechnicianIntervention),
    submitReport: (reference, report) => apply(reference, (id) => submitTechnicianReport(id, report)),
    sendMessage: async (reference, content) => {
      setPendingAction(`message:${reference}`);
      try {
        const message = await sendTechnicianInterventionMessage(reference, content);
        await loadDetail(reference);
        return message;
      } catch (requestError) {
        const value = errorMessage(requestError);
        setError(value);
        throw new Error(value);
      } finally {
        setPendingAction("");
      }
    },
  };
}
