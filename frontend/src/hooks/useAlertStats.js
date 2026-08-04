// hooks/useAlertStats.js
// Demonstration data for the beekeeper alert workspace. It deliberately stays
// local so the screen remains usable when the IoT backend is not running.
import { useMemo, useState } from 'react'

export const ALERT_TYPES = ['security', 'temperature', 'humidity', 'battery', 'sound']

export const TYPE_COLORS = {
  security: '#2563EB',
  temperature: '#EF4444',
  humidity: '#3B82F6',
  battery: '#D97706',
  sound: '#16A34A',
}

export const TYPE_LABELS = {
  security: 'Securite',
  temperature: 'Temperature',
  humidity: 'Humidite',
  battery: 'Batterie',
  sound: 'Sonore',
}

export const SENSOR_THRESHOLDS = {
  temperature: { attention: 35, urgent: 38, unit: '°C', min: 15, max: 45 },
  humidity: { attention: 70, urgent: 80, unit: '%', min: 30, max: 95 },
  battery: { low: 3.6, unit: 'V', min: 3.0, max: 4.2 },
  sound: { attention: 70, urgent: 85, unit: 'dB', min: 0, max: 110 },
}

export const DEMO_ALERT_HIVES = [
  { id: 4, name: 'IBEE-DEMO-04' },
  { id: 5, name: 'IBEE-DEMO-05' },
  { id: 6, name: 'IBEE-DEMO-06' },
  { id: 7, name: 'IBEE-DEMO-07' },
  { id: 8, name: 'IBEE-DEMO-08' },
]

const isoAt = (daysAgo, hours, minutes = 0) => {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hours, minutes, 0, 0)
  return date.toISOString()
}

const dayKey = (date) => date.toLocaleDateString('en-CA')
const shortDate = (date) => dayKey(date).slice(5).replace('-', '/')

const buildAlerts = () => [
  { id: 'ALT-0812', hive_id: 8, hive_name: 'IBEE-DEMO-08', type: 'humidity', measured_value: 78, measured_unit: '%', importance: 'attention', ts: isoAt(0, 8, 12) },
  { id: 'ALT-0811', hive_id: 5, hive_name: 'IBEE-DEMO-05', type: 'battery', measured_value: 3.42, measured_unit: 'V', importance: 'urgente', ts: isoAt(0, 7, 48) },
  { id: 'ALT-0810', hive_id: 4, hive_name: 'IBEE-DEMO-04', type: 'security', measured_value: null, measured_unit: '', importance: 'urgente', ts: isoAt(0, 6, 35) },
  { id: 'ALT-0809', hive_id: 8, hive_name: 'IBEE-DEMO-08', type: 'temperature', measured_value: 36.4, measured_unit: '°C', importance: 'attention', ts: isoAt(1, 16, 20) },
  { id: 'ALT-0808', hive_id: 6, hive_name: 'IBEE-DEMO-06', type: 'sound', measured_value: 77, measured_unit: 'dB', importance: 'attention', ts: isoAt(1, 11, 5) },
  { id: 'ALT-0807', hive_id: 5, hive_name: 'IBEE-DEMO-05', type: 'humidity', measured_value: 83, measured_unit: '%', importance: 'urgente', ts: isoAt(2, 14, 42) },
  { id: 'ALT-0806', hive_id: 4, hive_name: 'IBEE-DEMO-04', type: 'temperature', measured_value: 35.7, measured_unit: '°C', importance: 'attention', ts: isoAt(3, 15, 10) },
  { id: 'ALT-0805', hive_id: 8, hive_name: 'IBEE-DEMO-08', type: 'battery', measured_value: 3.58, measured_unit: 'V', importance: 'attention', ts: isoAt(4, 9, 35) },
  { id: 'ALT-0804', hive_id: 7, hive_name: 'IBEE-DEMO-07', type: 'sound', measured_value: 88, measured_unit: 'dB', importance: 'urgente', ts: isoAt(5, 18, 4) },
  { id: 'ALT-0803', hive_id: 6, hive_name: 'IBEE-DEMO-06', type: 'security', measured_value: null, measured_unit: '', importance: 'attention', ts: isoAt(6, 10, 18) },
]

const SENSOR_VALUES = {
  temperature: [29.2, 30.4, 31.1, 33.6, 35.7, 34.4, 36.4],
  humidity: [59, 63, 66, 72, 78, 75, 78],
  battery: [3.91, 3.83, 3.77, 3.68, 3.58, 3.51, 3.42],
  sound: [51, 57, 62, 68, 72, 77, 77],
  security: [0, 0, 1, 0, 0, 1, 1],
}

const buildSensorData = (type, selectedHiveId) => {
  const hiveOffset = selectedHiveId ? (Number(selectedHiveId) % 3) * 0.3 : 0
  const values = SENSOR_VALUES[type]
  return values.map((value, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (values.length - index - 1))
    const avg = type === 'security' ? null : Number((value + hiveOffset).toFixed(2))
    return {
      date: shortDate(date),
      min: avg == null ? null : Number((avg - (type === 'battery' ? 0.04 : 1.5)).toFixed(2)),
      max: avg == null ? null : Number((avg + (type === 'battery' ? 0.03 : 1.8)).toFixed(2)),
      avg,
      count: type === 'security' ? value : 1,
    }
  })
}

export function useAlertStats() {
  const [range, setRange] = useState('7j')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [selectedHiveId, setSelectedHiveId] = useState(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [impFilter, setImpFilter] = useState('')

  const allAlerts = useMemo(buildAlerts, [])

  const alerts = useMemo(() => allAlerts.filter((alert) => {
    if (selectedHiveId && alert.hive_id !== Number(selectedHiveId)) return false
    if (typeFilter && alert.type !== typeFilter) return false
    if (impFilter && alert.importance !== impFilter) return false
    const eventDate = dayKey(new Date(alert.ts))
    if (startDate && eventDate < startDate) return false
    if (endDate && eventDate > endDate) return false
    return true
  }), [allAlerts, selectedHiveId, typeFilter, impFilter, startDate, endDate])

  const kpis = useMemo(() => {
    const today = dayKey(new Date())
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yesterdayKey = dayKey(yesterday)
    const totalToday = alerts.filter((alert) => dayKey(new Date(alert.ts)) === today).length
    const totalYesterday = alerts.filter((alert) => dayKey(new Date(alert.ts)) === yesterdayKey).length
    const hiveCount = alerts.reduce((acc, alert) => {
      acc[alert.hive_name] = (acc[alert.hive_name] ?? 0) + 1
      return acc
    }, {})
    const typeCount = alerts.reduce((acc, alert) => {
      acc[alert.type] = (acc[alert.type] ?? 0) + 1
      return acc
    }, {})
    const hiveBreakdown = Object.entries(hiveCount)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
    const topHive = hiveBreakdown[0]
    const urgentPeriod = alerts.filter((alert) => alert.importance === 'urgente').length
    return {
      totalToday,
      deltaToday: totalToday - totalYesterday,
      totalPeriod: alerts.length,
      urgentPeriod,
      urgentPct: alerts.length ? Math.round((urgentPeriod / alerts.length) * 100) : 0,
      topHiveName: topHive?.name ?? 'Aucune',
      topHiveCount: topHive?.count ?? 0,
      hiveBreakdown,
      typeBreakdown: ALERT_TYPES.map((type) => ({ type, count: typeCount[type] ?? 0 })),
    }
  }, [alerts])

  const timelineData = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    const key = dayKey(date)
    const dayAlerts = alerts.filter((alert) => dayKey(new Date(alert.ts)) === key)
    return {
      date: shortDate(date),
      total: dayAlerts.length,
      urgente: dayAlerts.filter((alert) => alert.importance === 'urgente').length,
      attention: dayAlerts.filter((alert) => alert.importance === 'attention').length,
    }
  }), [alerts])

  const sensorData = useMemo(() => Object.fromEntries(
    ALERT_TYPES.map((type) => [type, buildSensorData(type, selectedHiveId)])
  ), [selectedHiveId])

  return {
    range, setRange,
    startDate, setStartDate,
    endDate, setEndDate,
    selectedHiveId, setSelectedHiveId,
    typeFilter, setTypeFilter,
    impFilter, setImpFilter,
    kpis,
    timelineData,
    timelineLoading: false,
    sensorData,
    sensorLoading: { temperature: false, humidity: false, battery: false, sound: false, security: false },
    alerts,
    alertsLoading: false,
  }
}
