import {
  defaultBiologicalMeasurements,
  defaultOperationalState,
  OPERATIONAL_SIGNAL_LABELS,
} from "./config/scenarios";

export function buildSimulationPayload(state, scenario) {
  const observedAt = state.values.observedAt || new Date().toISOString();
  const sequenceId = Number(state.values.sequenceId || Date.now());
  const correlationId = state.values.correlationId || globalThis.crypto?.randomUUID?.() || `simulation-${Date.now()}`;
  const states = state.domain === "OPERATIONAL"
    ? { ...defaultOperationalState, ...(scenario?.states || {}), ...state.states }
    : {};
  const measurements = {
    ...(state.domain === "BIOLOGICAL" ? defaultBiologicalMeasurements : {}),
    ...(scenario?.measurements || {}),
    ...state.values,
  };

  return {
    source: "SIMULATOR",
    transport: "HTTP",
    simulationType: state.domain,
    mode: state.mode,
    target: state.target,
    scenarioId: state.mode === "PREDEFINED_SCENARIO" ? state.scenarioId : null,
    event: {
      eventType: state.domain === "BIOLOGICAL" ? "BIOLOGICAL_MEASUREMENT" : "OPERATIONAL_SNAPSHOT",
      observedAt,
      sequenceId,
      correlationId,
    },
    measurements,
    states,
    metadata: {
      contractVersion: "1.0.0",
      firmwareVersion: "simulation-1.0",
      bootId: "SIMULATION-BOOT",
      lidOpenDurationMinutes: Number(measurements.lidOpenDurationMinutes || scenario?.metadata?.lidOpenDurationMinutes || 0),
      scenarioMetadata: scenario?.metadata || {},
    },
  };
}

export function buildDomainPayloadPreview(payload) {
  if (payload.simulationType === "BIOLOGICAL") {
    return {
      payload_version: payload.metadata.contractVersion,
      temperature_c: payload.measurements.temperatureCelsius,
      humidity_pct: payload.measurements.relativeHumidity,
      weight_kg: payload.measurements.weightKg ?? null,
      battery_v: payload.measurements.batteryVoltage,
      door_open: payload.measurements.doorOpen,
      sound_level: payload.measurements.soundLevelDb ?? null,
    };
  }

  return {
    payload_version: payload.metadata.contractVersion,
    boot_id: payload.metadata.bootId,
    sample_sequence: payload.event.sequenceId,
    firmware_version: payload.metadata.firmwareVersion,
    observed_at: payload.event.observedAt,
    sensors: Object.entries(payload.states)
      .filter(([signalType]) => Object.hasOwn(OPERATIONAL_SIGNAL_LABELS, signalType))
      .map(([signal_type, value]) => ({
        signal_type,
        value,
        acquisition_status: "OK",
        diagnostic_code: null,
      })),
  };
}

export function validateSimulationPayload(payload) {
  const errors = [];
  if (!payload.target.hiveId) errors.push("Sélectionnez une ruche cible.");
  if (!payload.target.deviceId) errors.push("Sélectionnez un équipement cible.");
  if (!payload.event.observedAt) errors.push("L'horodatage d'observation est obligatoire.");
  if (!Number.isInteger(payload.event.sequenceId) || payload.event.sequenceId < 0) errors.push("Le numéro de séquence doit être positif.");
  return { valid: errors.length === 0, errors };
}
