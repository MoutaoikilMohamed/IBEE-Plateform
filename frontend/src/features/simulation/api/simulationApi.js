import http from "../../../api/client";

export function submitSimulation(payload, options = {}) {
  return http.post("/api/simulations", payload, { signal: options.signal }).then((response) => response.data);
}
