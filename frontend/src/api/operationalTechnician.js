import http from "./client";

export const getOperationalDashboard = () =>
  http.get("/api/supervisor/operational/dashboard").then((response) => response.data);

export const simulateOperationalDecision = (payload) =>
  http.post("/api/supervisor/operational/simulate", payload).then((response) => response.data);
