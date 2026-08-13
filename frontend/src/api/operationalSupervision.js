import http from "./client";

export const getOperationalDashboard = () =>
  http.get("/api/supervisor/operational/dashboard").then((response) => response.data);

export const getOperationalDecisions = (params = {}) =>
  http.get("/api/supervisor/operational/decisions", { params })
    .then((response) => response.data)
    // Lets an already-running backend continue to display its persisted
    // dashboard decisions until it is restarted with the new read endpoints.
    .catch((error) => {
      if (error?.response?.status !== 404) throw error;
      return getOperationalDashboard().then((payload) => ({
        decisions: payload?.decisions || [],
        fallback: "dashboard",
      }));
    });

export const getOperationalDecision = (decisionId) =>
  http.get(`/api/supervisor/operational/decisions/${decisionId}`).then((response) => response.data);

export const getOperationalDecisionTrace = (decisionId) =>
  http.get(`/api/supervisor/operational/decisions/${decisionId}/trace`).then((response) => response.data);

export const simulateOperationalDecision = (payload) =>
  http.post("/api/supervisor/operational/simulate", payload).then((response) => response.data);

export const getOperationalTwinAnnotations = (hiveId) =>
  http.get(`/api/supervisor/operational/twins/${hiveId}/annotations`).then((response) => response.data);

export const createOperationalTwinAnnotation = (hiveId, payload) =>
  http.post(`/api/supervisor/operational/twins/${hiveId}/annotations`, payload).then((response) => response.data);

export const getApiculteurOperationalTwins = (apiculteurId) =>
  http.get(`/api/apiculteurs/${apiculteurId}/operational-twins`).then((response) => response.data);

export const getRecentSimulations = (params = {}) =>
  http.get("/api/simulations/recent", { params }).then((response) => response.data);
