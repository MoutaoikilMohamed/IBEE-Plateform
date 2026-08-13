import http from "./client";

const unwrap = (request) => request.then((response) => response.data);

export const getSupervisorAnomalies = (params) => unwrap(http.get("/api/supervisor/coordination/anomalies", { params }));
export const createAnomalyFromEvent = (eventId) => unwrap(http.post(`/api/supervisor/coordination/anomalies/from-event/${eventId}`));
export const createAnomalyFromTwinSignal = (hiveId, signalType) => unwrap(http.post(`/api/supervisor/coordination/anomalies/from-twin/${hiveId}`, { signal_type: signalType }));
export const qualifyAnomaly = (code, note) => unwrap(http.post(`/api/supervisor/coordination/anomalies/${code}/qualify`, { note }));
export const markAnomalyFalsePositive = (code, note) => unwrap(http.post(`/api/supervisor/coordination/anomalies/${code}/false-positive`, { note }));
export const createIncident = (code, payload) => unwrap(http.post(`/api/supervisor/coordination/anomalies/${code}/incidents`, payload));
export const getSupervisorIncidents = () => unwrap(http.get("/api/supervisor/coordination/incidents"));
export const getSupervisorIncident = (reference) => unwrap(http.get(`/api/supervisor/coordination/incidents/${reference}`));
export const configureIncident = (reference, payload) => unwrap(http.post(`/api/supervisor/coordination/incidents/${reference}/configure`, payload));
export const closeIncident = (reference, expectedVersion) => unwrap(http.post(`/api/supervisor/coordination/incidents/${reference}/close`, { expected_version: expectedVersion }));
