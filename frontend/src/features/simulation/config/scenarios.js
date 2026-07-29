export const OPERATIONAL_SIGNAL_LABELS = {
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Couvercle",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Alimentation de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
};

export const defaultOperationalState = {
  HIVE_AT_REFERENCE: true,
  LID_CLOSED: true,
  MAIN_POWER_PRESENT: true,
  BACKUP_POWER_AVAILABLE: true,
  INSIDE_GEOFENCE: true,
  deviceOnline: true,
  doorSensorOnline: true,
};

export const defaultBiologicalMeasurements = {
  temperatureCelsius: 34.2,
  relativeHumidity: 62,
  weightKg: 41.8,
  batteryVoltage: 3.9,
  doorOpen: false,
  soundLevelDb: 45,
};

export const operationalScenarios = [
  {
    id: "BATTERY_CRITICAL",
    name: "Alimentation principale perdue",
    description: "La ruche bascule sans alimentation principale ni secours disponible.",
    category: "Énergie",
    severityHint: "CRITICAL",
    duration: "Immédiat",
    states: { MAIN_POWER_PRESENT: false, BACKUP_POWER_AVAILABLE: false },
    metadata: { lidOpenDurationMinutes: 0 },
  },
  {
    id: "DOOR_OPEN_TOO_LONG",
    name: "Couvercle ouvert trop longtemps",
    description: "Le contact du couvercle reste ouvert au-delà de la durée critique.",
    category: "Accès",
    severityHint: "CRITICAL",
    duration: "> 10 min",
    states: { LID_CLOSED: false },
    metadata: { lidOpenDurationMinutes: 15 },
  },
  {
    id: "SENSOR_SILENCE",
    name: "Silence de capteur",
    description: "La livraison simulée indique un silence prolongé de l'équipement.",
    category: "Connectivité",
    severityHint: "WARNING",
    duration: "20 min",
    states: { deviceOnline: false },
    measurements: { silenceDurationSeconds: 1200 },
  },
  {
    id: "DEVICE_OFFLINE",
    name: "Équipement hors ligne",
    description: "Le nœud opérationnel ne répond plus pendant le cycle courant.",
    category: "Connectivité",
    severityHint: "WARNING",
    duration: "En cours",
    states: { deviceOnline: false },
  },
  {
    id: "DELAYED_EVENT",
    name: "Événement fortement retardé",
    description: "La télémétrie présente une latence simulée élevée avant l'arrivée au backend.",
    category: "Temporalité",
    severityHint: "WARNING",
    duration: "45 s",
    measurements: { simulatedLatencySeconds: 45 },
  },
  {
    id: "OUT_OF_ORDER_EVENT",
    name: "Ordre de séquence anormal",
    description: "Le numéro de séquence fourni est destiné à tester le contrôle d'ordre.",
    category: "Temporalité",
    severityHint: "WARNING",
    duration: "Ponctuel",
    metadata: { sequenceOffset: -2 },
  },
  {
    id: "DOOR_SENSOR_UNAVAILABLE",
    name: "Capteur de couvercle indisponible",
    description: "Le contact est présent mais son acquisition est déclarée indisponible.",
    category: "Capteur",
    severityHint: "WARNING",
    duration: "En cours",
    states: { doorSensorOnline: false },
  },
  {
    id: "CONFLICTING_MEASUREMENT",
    name: "Position incohérente",
    description: "La référence est détectée alors que la ruche est hors de sa zone autorisée.",
    category: "Position",
    severityHint: "WARNING",
    duration: "Ponctuel",
    states: { HIVE_AT_REFERENCE: true, INSIDE_GEOFENCE: false },
  },
  {
    id: "HIGH_TEMPERATURE",
    name: "Température élevée",
    description: "Scénario de contexte environnemental, conservé pour les profils futurs.",
    category: "Environnement",
    severityHint: "WARNING",
    duration: "30 min",
    measurements: { temperatureCelsius: 42 },
  },
];

export const biologicalScenarios = [
  {
    id: "BIOLOGICAL_SUMMER_HEAT",
    name: "Chaleur estivale modérée",
    description: "Mesures historiques évaluées par la politique biologique isolée.",
    category: "Environnement",
    severityHint: "WARNING",
    duration: "30 min",
    measurements: { temperatureCelsius: 38.5, relativeHumidity: 58, weightKg: 41.8, batteryVoltage: 3.9, doorOpen: false, soundLevelDb: 45 },
  },
  {
    id: "BIOLOGICAL_LOW_WEIGHT",
    name: "Observation de poids",
    description: "Le poids est enregistré sans déduire seul un état biologique de la colonie.",
    category: "Observation",
    severityHint: "NORMAL",
    duration: "Ponctuel",
    measurements: { temperatureCelsius: 34, relativeHumidity: 62, weightKg: 26.4, batteryVoltage: 3.9, doorOpen: false, soundLevelDb: 45 },
  },
  {
    id: "BIOLOGICAL_LOW_BATTERY",
    name: "Batterie faible",
    description: "La tension historique est basse ; le scénario reste isolé du Twin opérationnel.",
    category: "Énergie",
    severityHint: "CRITICAL",
    duration: "En cours",
    measurements: { temperatureCelsius: 34, relativeHumidity: 62, weightKg: 41.8, batteryVoltage: 2.9, doorOpen: false, soundLevelDb: 45 },
  },
];

export const operationalFieldGroups = [
  {
    id: "environment",
    title: "Environnement",
    fields: [
      ["temperatureCelsius", "Température", "°C", -10, 60, 34.2],
      ["relativeHumidity", "Humidité relative", "%", 0, 100, 62],
      ["weightKg", "Poids", "kg", 0, 100, 41.8],
      ["soundLevelDb", "Niveau sonore", "dB", 0, 120, 45],
    ],
  },
  {
    id: "energy",
    title: "Énergie",
    fields: [
      ["batteryVoltage", "Tension batterie", "V", 2.5, 5.5, 3.9],
      ["batteryLevelPercent", "Niveau batterie", "%", 0, 100, 78],
    ],
  },
  {
    id: "connectivity",
    title: "Connectivité et livraison",
    fields: [
      ["rssi", "RSSI", "dBm", -140, -20, -87],
      ["snr", "SNR", "dB", -20, 20, 7],
      ["silenceDurationSeconds", "Silence simulé", "s", 0, 3600, 0],
      ["simulatedLatencySeconds", "Latence simulée", "s", 0, 120, 0],
    ],
  },
];

export const biologicalFieldGroups = [
  {
    id: "biological-environment",
    title: "Mesures environnementales",
    fields: [
      ["temperatureCelsius", "Température", "°C", -10, 60, 34.2],
      ["relativeHumidity", "Humidité relative", "%", 0, 100, 62],
      ["weightKg", "Poids", "kg", 0, 100, 41.8],
      ["soundLevelDb", "Niveau sonore", "dB", 0, 120, 45],
    ],
  },
  {
    id: "biological-energy",
    title: "Énergie historique",
    fields: [["batteryVoltage", "Tension batterie", "V", 2.5, 5.5, 3.9]],
  },
];
