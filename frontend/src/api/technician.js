import http from "./client";

export const getTechnicianPipelineSummary = () =>
  http.get("/api/technician/pipeline/summary").then((response) => response.data);

export const getTechnicianValidationTraces = (limit = 50) =>
  http.get("/api/technician/traces", { params: { limit } }).then((response) => response.data);

export const getTechnicianCandidates = (limit = 50) =>
  http.get("/api/technician/candidates", { params: { limit } }).then((response) => response.data);

export const getTechnicianTwins = () =>
  http.get("/api/technician/twins").then((response) => response.data);

export const getTechnicianTwin = (hiveId) =>
  http.get(`/api/technician/twins/${hiveId}`).then((response) => response.data);

export const reviewTechnicianCandidate = (candidateId, action, note) =>
  http.post(`/api/technician/candidates/${candidateId}/review`, { action, note })
    .then((response) => response.data);
