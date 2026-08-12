import http from "./client";

const unwrap = (request) => request.then((response) => response.data);

export const getCoordinationConversations = () => unwrap(http.get("/api/coordination/conversations")).then((payload) => payload.items || []);
export const getCoordinationConversation = (reference) => unwrap(http.get(`/api/coordination/conversations/${reference}`));
export const sendCoordinationMessage = (reference, payload) => unwrap(http.post(`/api/coordination/conversations/${reference}/messages`, payload));
export const getCoordinationNotifications = (unreadOnly = false) => unwrap(http.get("/api/coordination/notifications", { params: { unread_only: unreadOnly } })).then((payload) => payload.items || []);
export const markCoordinationNotificationsRead = (notificationIds = []) => unwrap(http.post("/api/coordination/notifications/read", { notification_ids: notificationIds }));

export function getCoordinationConversationWsUrl(reference) {
  const rawBase = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const wsBase = rawBase.replace(/^http/, "ws").replace(/\/$/, "");
  const token = localStorage.getItem("access_token");
  return `${wsBase}/api/coordination/ws/coordination/conversations/${encodeURIComponent(reference)}?token=${encodeURIComponent(token || "")}`;
}
