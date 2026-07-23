import http from "./client";

export const getOperationalDashboard = () =>
  http.get("/api/technician/operational/dashboard").then((response) => response.data);

export const simulateOperationalDecision = (payload) =>
  http.post("/api/technician/operational/simulate", payload).then((response) => response.data);
