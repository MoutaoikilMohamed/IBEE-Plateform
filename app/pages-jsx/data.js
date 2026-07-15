export const measurements = [
  { sensor: "TEMP-001", label: "Température", value: "34.2 °C", source: "ChirpStack", time: "10:42:19", decision: "ACCEPTED", latency: "1.2 s", tone: "ok" },
  { sensor: "HUM-001", label: "Humidité", value: "62 %", source: "ChirpStack", time: "10:42:13", decision: "ACCEPTED", latency: "1.1 s", tone: "ok" },
  { sensor: "WEIGHT-001", label: "Poids", value: "41.8 kg", source: "Simulateur", time: "10:42:10", decision: "SUSPICIOUS", latency: "2.6 s", tone: "warn" },
  { sensor: "BAT-001", label: "Batterie", value: "3.9 V", source: "ChirpStack", time: "10:42:06", decision: "ACCEPTED", latency: "1.3 s", tone: "ok" },
  { sensor: "DOOR-001", label: "Porte", value: "Fermée", source: "ChirpStack", time: "10:41:59", decision: "ACCEPTED", latency: "1.0 s", tone: "ok" },
  { sensor: "WEIGHT-001", label: "Poids", value: "58.9 kg", source: "Webhook", time: "10:41:40", decision: "REJECTED", latency: "2.8 s", tone: "bad" },
];

export const sources = [
  { name: "ChirpStack EU868", kind: "HTTP / Kafka", adapter: "ChirpStackUplinkAdapter", status: "Connectée", last: "Il y a 8 s", volume: "1 284" },
  { name: "Simulateur interne", kind: "REST", adapter: "SimulatorAdapter", status: "Connectée", last: "Il y a 2 min", volume: "246" },
  { name: "Webhook de test", kind: "HTTP", adapter: "TestPayloadAdapter", status: "En veille", last: "Il y a 34 min", volume: "82" },
  { name: "MQTT externe", kind: "MQTT", adapter: "MqttUplinkAdapter", status: "À configurer", last: "—", volume: "0" },
];

export const validationRules = [
  ["Température plausible", "temperature_c", "-10 à 60 °C", "Bloquante", "Active"],
  ["Humidité plausible", "humidity_pct", "0 à 100 %", "Bloquante", "Active"],
  ["Poids non négatif", "weight_kg", "≥ 0 kg", "Bloquante", "Active"],
  ["Variation de poids", "weight_kg", "± 12 kg / 10 min", "Avertissement", "Active"],
  ["Batterie plausible", "battery_v", "2.5 à 5.0 V", "Avertissement", "Active"],
  ["Coordonnées GPS", "gps_lat / gps_lng", "WGS84 valide", "Bloquante", "Active"],
];

export const payloadExample = `{
  "deviceInfo": { "devEui": "70B3D57ED0045678" },
  "time": "2026-07-12T10:42:19Z",
  "object": {
    "temperature": 34.2,
    "humidity": 62,
    "weight": 41.8,
    "battery": 3.9
  }
}`;

export const flowEvents = [
  ["SOURCE — ChirpStack EU868", "10:42:19.587", "Uplink reçu", "Gateway EU868-AMS-01 · Port 5", "orange"],
  ["ADAPTER", "10:42:19.593", "ChirpStackUplinkAdapter", "Payload traduit vers MeasurementCommand", "orange"],
  ["VALIDATION STRUCTURELLE", "10:42:19.716", "Schéma MeasurementCommand v1", "6 champs requis · Types conformes", "green"],
  ["VALIDATION PHYSIQUE", "10:42:19.742", "Température plausible", "34.2 °C dans la plage -10 à 60 °C", "green"],
  ["DÉCISION", "10:42:19.970", "Mesure ACCEPTED", "8 règles sur 8 validées", "green"],
  ["PERSISTANCE", "10:42:20.012", "Mesure enregistrée", "measurement.id: 7f3c9e9b...", "navy"],
  ["DIGITAL TWIN", "10:42:20.096", "État Ruche 1 recalculé", "Température 34.2 °C · État Normal", "navy"],
  ["TEMPS RÉEL", "10:42:20.184", "Événement SSE publié", "hive_state_updated · dashboard synchronisé", "navy"],
];
