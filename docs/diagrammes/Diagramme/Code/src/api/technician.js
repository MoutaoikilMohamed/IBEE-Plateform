import http from "./client";

export const getTechnicianPipelineSummary = () =>
  http.get("/api/technician/pipeline/summary").then((response) => response.data);

export const getTechnicianValidationSummary = (hours = 24) =>
  http.get("/api/technician/validation/summary", { params: { hours } })
    .then((response) => response.data);

export const getTechnicianRuleCatalog = (hours = 24) =>
  http.get("/api/technician/validation/rules", { params: { hours } })
    .then((response) => response.data);

export const getTechnicianChirpStackSource = () =>
  http.get("/api/technician/sources/chirpstack").then((response) => response.data);

export const getTechnicianValidationTraces = (limit = 50, hours = null) =>
  http.get("/api/technician/traces", { params: { limit, ...(hours ? { hours } : {}) } })
    .then((response) => response.data);

export const getLatestTechnicianIngestionTrace = () =>
  http.get("/api/technician/ingestion-traces/latest").then((response) => response.data);

export const getTechnicianIngestionTrace = (publicId) =>
  http.get(`/api/technician/ingestion-traces/${publicId}`).then((response) => response.data);

export const getTechnicianCandidates = (limit = 50) =>
  http.get("/api/technician/candidates", { params: { limit } }).then((response) => response.data);

export const getTechnicianTwins = () =>
  http.get("/api/technician/twins").then((response) => response.data);

export const getTechnicianTwinSummary = () =>
  http.get("/api/technician/twins/summary").then((response) => response.data);

export const getTechnicianTwin = (hiveId) =>
  http.get(`/api/technician/twins/${hiveId}`).then((response) => response.data);

export const simulateTechnicianTwin = (hiveId, scenario) =>
  http.post(`/api/technician/twins/${hiveId}/simulate`, scenario)
    .then((response) => response.data);

export const getTechnicianTestCampaigns = (limit = 20) =>
  http.get("/api/technician/quality/campaigns", { params: { limit } })
    .then((response) => response.data);

export const getLatestTechnicianTestCampaign = () =>
  http.get("/api/technician/quality/campaigns/latest")
    .then((response) => response.data);

export const getTechnicianTestCampaign = (publicId) =>
  http.get(`/api/technician/quality/campaigns/${publicId}`)
    .then((response) => response.data);

export const dryRunTechnicianMapping = (source, payload) =>
  http.post(`/api/technician/mappings/${source}/dry-run`, { payload })
    .then((response) => response.data);

export const executeTechnicianPipelineSandbox = (source, payload) =>
  http.post(`/api/technician/sandbox/${source}/execute`, { payload })
    .then((response) => response.data);

export const reviewTechnicianCandidate = (candidateId, decision) =>
  http.post(`/api/technician/candidates/${candidateId}/review`, decision)
    .then((response) => response.data);
