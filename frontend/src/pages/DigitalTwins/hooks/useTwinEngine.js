import { useMemo, useState } from 'react'
import { Ruche } from '../engine/twinDomain'

export function project25D(position) {
  const z = position.z ?? 0
  return {
    left: `${position.x + z * 1.7}%`,
    top: `${position.y - z * 2.2}%`,
    transform: `translate(-50%, -50%) scale(${1 + z * 0.025})`,
    zIndex: 20 + z,
  }
}

export function useTwinEngine({ hive, latest, thresholds }) {
  const ruche = useMemo(
    () => new Ruche({ hive, latest, thresholds }),
    [hive, latest, thresholds],
  )

  const [hivePose, setHivePose] = useState({
    x: 50,
    y: 55,
    z: 6,
    rotateX: -10,
    rotateY: -18,
    rotateZ: 0,
  })
  const [positions, setPositions] = useState({})
  const [selectedSensorId, setSelectedSensorId] = useState('TEMP-001')

  const sensors = useMemo(
    () => ruche.capteurs.map((sensor) => Object.assign(
      Object.create(Object.getPrototypeOf(sensor)),
      sensor,
      { position: positions[sensor.id] ?? sensor.position },
    )),
    [ruche, positions],
  )

  const selectedSensor = sensors.find((sensor) => sensor.id === selectedSensorId) ?? sensors[0]

  const moveSensor = (sensorId, deltaX, deltaY) => {
    setPositions((current) => {
      const sensor = sensors.find((item) => item.id === sensorId)
      const origin = current[sensorId] ?? sensor?.position
      if (!origin) return current

      return {
        ...current,
        [sensorId]: {
          ...origin,
          x: Math.min(92, Math.max(8, origin.x + deltaX)),
          y: Math.min(86, Math.max(14, origin.y + deltaY)),
        },
      }
    })
  }

  const moveHive = (deltaX, deltaY) => {
    setHivePose((current) => ({
      ...current,
      x: Math.min(58, Math.max(42, current.x + deltaX)),
      y: Math.min(62, Math.max(46, current.y + deltaY)),
    }))
  }

  const rotateHive = (deltaX, deltaY) => {
    setHivePose((current) => ({
      ...current,
      rotateY: Math.min(36, Math.max(-44, current.rotateY + deltaX)),
      rotateX: Math.min(6, Math.max(-24, current.rotateX - deltaY)),
    }))
  }

  return {
    ruche,
    hivePose,
    sensors,
    selectedSensor,
    selectedSensorId,
    setSelectedSensorId,
    moveSensor,
    moveHive,
    rotateHive,
  }
}
