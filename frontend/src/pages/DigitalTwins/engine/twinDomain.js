export class Capteur {
  constructor({ id, label, type, unit, value, status = 'normal', position }) {
    this.id = id
    this.label = label
    this.type = type
    this.unit = unit
    this.value = value
    this.status = status
    this.position = position
  }

  get displayValue() {
    if (this.value === null || this.value === undefined) return '--'
    if (this.type === 'door') return this.value ? 'Ouverte' : 'Fermee'
    if (typeof this.value === 'number') return `${Number(this.value.toFixed(1))}${this.unit}`
    return `${this.value}${this.unit ?? ''}`
  }
}

export class TemperatureCapteur extends Capteur {
  constructor(value, thresholds, position) {
    const status = value == null
      ? 'offline'
      : value > (thresholds?.temp_urgente ?? 40)
        ? 'critical'
        : value > (thresholds?.temp_attention ?? 35)
          ? 'warning'
          : 'normal'

    super({ id: 'TEMP-001', label: 'Temperature', type: 'temperature', unit: '°C', value, status, position })
  }
}

export class HumiditeCapteur extends Capteur {
  constructor(value, thresholds, position) {
    const status = value == null
      ? 'offline'
      : value > (thresholds?.hum_urgente ?? 80)
        ? 'critical'
        : value > (thresholds?.hum_attention ?? 70)
          ? 'warning'
          : 'normal'

    super({ id: 'HUM-001', label: 'Humidite', type: 'humidity', unit: '%', value, status, position })
  }
}

export class PoidsCapteur extends Capteur {
  constructor(value, position) {
    super({ id: 'WEIGHT-001', label: 'Poids', type: 'weight', unit: 'kg', value, status: value == null ? 'offline' : 'normal', position })
  }
}

export class BatterieCapteur extends Capteur {
  constructor(value, thresholds, position) {
    const status = value == null
      ? 'offline'
      : value <= ((thresholds?.battery_v ?? 3.5) - 0.3)
        ? 'critical'
        : value <= (thresholds?.battery_v ?? 3.5)
          ? 'warning'
          : 'normal'

    super({ id: 'BAT-001', label: 'Batterie', type: 'battery', unit: 'V', value, status, position })
  }
}

export class PorteCapteur extends Capteur {
  constructor(value, position) {
    super({ id: 'DOOR-001', label: 'Porte', type: 'door', unit: '', value, status: value ? 'critical' : 'normal', position })
  }
}

export class Ruche {
  constructor({ hive, latest, thresholds }) {
    this.id = hive?.id
    this.name = hive?.name ?? 'Ruche'
    this.location = hive?.location_name ?? 'Emplacement non defini'
    this.latest = latest
    this.thresholds = thresholds
    this.capteurs = this.buildCapteurs()
  }

  buildCapteurs() {
    const l = this.latest ?? {}
    const t = this.thresholds ?? {}
    return [
      new TemperatureCapteur(l.temperature_c, t, { x: 22, y: 26, z: 3 }),
      new HumiditeCapteur(l.humidity_pct, t, { x: 10, y: 16, z: 3 }),
      new PoidsCapteur(l.weight_kg, { x: 46, y: 86, z: 2 }),
      new BatterieCapteur(l.battery_v, t, { x: 89, y: 20, z: 3 }),
      new PorteCapteur(l.door_open, { x: 56, y: 49, z: 5 }),
    ]
  }

  get status() {
    if (this.capteurs.some((sensor) => sensor.status === 'critical')) return 'critical'
    if (this.capteurs.some((sensor) => sensor.status === 'warning')) return 'warning'
    if (this.capteurs.every((sensor) => sensor.status === 'offline')) return 'offline'
    return 'normal'
  }
}
