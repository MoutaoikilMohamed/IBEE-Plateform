export const measurements = [
  { sensor: "TEMP-001", label: "Température", value: "34.2 °C", source: "ChirpStack", time: "10:42:19", decision: "ACCEPTED", latency: "612 ms", tone: "ok" },
  { sensor: "HUM-001", label: "Humidité", value: "62 %", source: "ChirpStack", time: "10:42:19", decision: "ACCEPTED", latency: "612 ms", tone: "ok" },
  { sensor: "WEIGHT-001", label: "Poids", value: "41.8 kg", source: "Simulateur", time: "10:42:10", decision: "SUSPICIOUS", latency: "428 ms", tone: "warn" },
  { sensor: "BAT-001", label: "Batterie", value: "3.9 V", source: "ChirpStack", time: "10:42:06", decision: "ACCEPTED", latency: "584 ms", tone: "ok" },
  { sensor: "TEMP-001", label: "Température", value: "34.2 °C", source: "ChirpStack", time: "10:41:59", decision: "DUPLICATE", latency: "41 ms", tone: "neutral" },
  { sensor: "HUM-004", label: "Humidité", value: "147 %", source: "Webhook", time: "10:41:40", decision: "REJECTED", latency: "356 ms", tone: "bad" },
];

export const sources = [
  { name: "ChirpStack EU868", kind: "HTTP / Kafka", adapter: "ChirpStackAdapter", status: "Connectée", last: "Il y a 8 s", volume: "1 284" },
  { name: "Simulateur interne", kind: "REST", adapter: "SimulatorAdapter", status: "Connectée", last: "Il y a 2 min", volume: "246" },
  { name: "Webhook de test", kind: "HTTP", adapter: "ChirpStackAdapter", status: "En veille", last: "Il y a 34 min", volume: "82" },
  { name: "MQTT externe", kind: "MQTT", adapter: "MqttAdapter", status: "À configurer", last: "—", volume: "0" },
];

export const validationRules = [
  ["Fraîcheur de la mesure", "observed_at", "≤ 15 minutes", "Avertissement", "Qualité"],
  ["Horodatage futur", "observed_at", "tolérance ≤ 2 minutes", "Bloquante", "Qualité"],
  ["Température physique", "temperature_c", "-40 à 85 °C", "Bloquante", "Physique"],
  ["Humidité physique", "humidity_pct", "0 à 100 %", "Bloquante", "Physique"],
  ["Coordonnées GPS", "gps_lat / gps_lng", "WGS84 valide", "Bloquante", "Physique"],
  ["Ordre des mesures", "observed_at", "postérieure à la dernière fiable", "Avertissement", "Temporelle"],
  ["Variation de température", "temperature_c", "delta ≤ 20 °C", "Avertissement", "Temporelle"],
];

export const payloadExample = `{
  "deviceInfo": { "devEui": "70B3D57ED0045678" },
  "deduplicationId": "uplink-789",
  "time": "2026-07-13T10:42:19Z",
  "object": {
    "temperature": 34.2,
    "humidity": 62,
    "weightKg": 41.8,
    "battery_v": 3.9
  }
}`;

export const flowEvents = [
  { stage: "SOURCE", time: "10:42:19.587", title: "RawIoTEnvelope reçu", detail: "ChirpStack EU868 · Device 70B3D57ED0045678", tone: "orange", outcome: "PASS" },
  { stage: "CONTRAT SOURCE", time: "10:42:19.593", title: "SourceContractValidator", detail: "Contrat ChirpStack v4 valide", tone: "green", outcome: "PASS" },
  { stage: "ADAPTATION", time: "10:42:19.612", title: "ChirpStackAdapter", detail: "Payload converti en MeasurementCommand", tone: "orange", outcome: "PASS" },
  { stage: "IDEMPOTENCE", time: "10:42:19.648", title: "IdempotencyGuard : NEW", detail: "Identité réservée · aucun doublon détecté", tone: "green", outcome: "NEW" },
  { stage: "RÉFÉRENCE MÉTIER", time: "10:42:19.681", title: "DeviceHiveResolver", detail: "Device associé à Ruche 1", tone: "green", outcome: "RESOLVED" },
  { stage: "VALIDATION", time: "10:42:19.742", title: "ValidationEngine", detail: "Qualité, physique et cohérence temporelle", tone: "green", outcome: "PASS" },
  { stage: "DÉCISION", time: "10:42:19.770", title: "ValidationResult : ACCEPTED", detail: "Score 100/100 · ruleset v1", tone: "green", outcome: "ACCEPTED" },
  { stage: "PERSISTANCE", time: "10:42:19.844", title: "Transaction atomique", detail: "Measurement + ValidationTrace + ProcessedEvent", tone: "navy", outcome: "COMMITTED" },
  { stage: "DIGITAL TWIN", time: "10:42:19.910", title: "TwinProjectionService", detail: "Température et humidité synchronisées · santé NORMAL", tone: "navy", outcome: "UPDATED" },
  { stage: "TEMPS RÉEL", time: "10:42:20.012", title: "SSE publié", detail: "État fiable de Ruche 1 diffusé", tone: "navy", outcome: "PUBLISHED" },
];

export const twinCards = [
  { name: "Ruche 1", health: "NORMAL", healthTone: "ok", connectivity: "ONLINE", lifecycle: "ACTIVE", temp: "34.2 °C", hum: "62 %", weight: "41.8 kg", sync: "Il y a 8 s" },
  { name: "Ruche 2", health: "DEGRADED", healthTone: "warn", connectivity: "ONLINE", lifecycle: "ACTIVE", temp: "37.8 °C", hum: "71 %", weight: "36.2 kg", sync: "Il y a 24 s" },
  { name: "Ruche 3", health: "NORMAL", healthTone: "ok", connectivity: "DELAYED", lifecycle: "ACTIVE", temp: "32.4 °C", hum: "58 %", weight: "39.5 kg", sync: "Il y a 18 min" },
  { name: "Ruche 4", health: "CRITICAL", healthTone: "bad", connectivity: "OFFLINE", lifecycle: "ACTIVE", temp: "—", hum: "—", weight: "28.1 kg", sync: "Il y a 3 h" },
];
