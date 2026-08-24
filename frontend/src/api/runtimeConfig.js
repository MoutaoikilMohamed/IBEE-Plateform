const configuredApiUrl = typeof window !== "undefined"
  ? window.__IBEE_CONFIG__?.API_URL
  : "";

export const apiBaseUrl = configuredApiUrl
  || import.meta.env.VITE_API_URL
  || "http://localhost:8000";
