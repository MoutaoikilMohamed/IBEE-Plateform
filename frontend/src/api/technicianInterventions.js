import http from "./client";

const data = (response) => response.data;

export const listTechnicianInterventions = (params) =>
  http.get("/api/technician/interventions", { params }).then(data);

export const getTechnicianIntervention = (reference) =>
  http.get(`/api/technician/interventions/${reference}`).then(data);

export const acceptTechnicianIntervention = (reference) =>
  http.post(`/api/technician/interventions/${reference}/accept`).then(data);

export const refuseTechnicianIntervention = (reference, reason) =>
  http.post(`/api/technician/interventions/${reference}/refuse`, { reason }).then(data);

export const startTechnicianIntervention = (reference) =>
  http.post(`/api/technician/interventions/${reference}/start`).then(data);

export const saveTechnicianDiagnosis = (reference, payload) =>
  http.post(`/api/technician/interventions/${reference}/diagnosis`, payload).then(data);

export const addTechnicianProgress = (reference, message) =>
  http.post(`/api/technician/interventions/${reference}/progress`, { message }).then(data);

export const blockTechnicianIntervention = (reference, reason) =>
  http.post(`/api/technician/interventions/${reference}/block`, { reason }).then(data);

export const resumeTechnicianIntervention = (reference) =>
  http.post(`/api/technician/interventions/${reference}/resume`).then(data);

export const submitTechnicianReport = (reference, report) =>
  http.post(`/api/technician/interventions/${reference}/report`, { report }).then(data);

export const sendTechnicianInterventionMessage = (reference, content) =>
  http.post(`/api/technician/interventions/${reference}/messages`, { content }).then(data);
