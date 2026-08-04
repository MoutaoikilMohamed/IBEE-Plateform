import http from "./client";

export const getOperationalDashboard = () =>
  http.get("/api/supervisor/operational/dashboard").then((response) => response.data);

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
