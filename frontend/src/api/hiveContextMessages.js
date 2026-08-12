import http from "./client";

export const getHiveContextMessages = (hiveId) =>
  http
    .get(`/api/hives/${hiveId}/context-messages`)
    .then((response) => response.data);

export const sendHiveContextMessage = (hiveId, payload) =>
  http
    .post(`/api/hives/${hiveId}/context-messages`, payload)
    .then((response) => response.data);
