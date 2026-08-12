export const BIOLOGICAL_PROFILE_ACTIVATED_EVENT = "ibee:biological-profile-activated";

export function publishBiologicalProfileActivated(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(BIOLOGICAL_PROFILE_ACTIVATED_EVENT, { detail }));
}

export function subscribeToBiologicalProfileActivation(listener) {
  if (typeof window === "undefined") return () => {};
  const handler = (event) => listener(event.detail || {});
  window.addEventListener(BIOLOGICAL_PROFILE_ACTIVATED_EVENT, handler);
  return () => window.removeEventListener(BIOLOGICAL_PROFILE_ACTIVATED_EVENT, handler);
}
