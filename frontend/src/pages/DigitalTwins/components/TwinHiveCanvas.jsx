import React, { useRef } from 'react'
import { Battery, DoorOpen, Droplets, Gauge, Scale, Thermometer } from 'lucide-react'
import { project25D } from '../hooks/useTwinEngine'

const statusStyles = {
  normal: 'bg-emerald-500 border-emerald-200 text-white shadow-emerald-200',
  warning: 'bg-amber-500 border-amber-200 text-white shadow-amber-200',
  critical: 'bg-red-500 border-red-200 text-white shadow-red-200',
  offline: 'bg-gray-400 border-gray-200 text-white shadow-gray-200',
}

const icons = {
  temperature: Thermometer,
  humidity: Droplets,
  weight: Scale,
  battery: Battery,
  door: DoorOpen,
}

const SensorNode = ({ sensor, active, onSelect, onMove }) => {
  const dragRef = useRef(null)
  const Icon = icons[sensor.type] ?? Gauge
  const style = project25D(sensor.position)

  const onPointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
    }
    onSelect(sensor.id)
  }

  const onPointerMove = (event) => {
    if (!dragRef.current) return
    const dx = (event.clientX - dragRef.current.x) / 4
    const dy = (event.clientY - dragRef.current.y) / 4
    dragRef.current = { x: event.clientX, y: event.clientY }
    onMove(sensor.id, dx, dy)
  }

  const onPointerUp = () => {
    dragRef.current = null
  }

  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={() => onSelect(sensor.id)}
      style={style}
      className={`absolute select-none rounded-2xl border-[5px] shadow-xl transition-all cursor-grab active:cursor-grabbing
        ${statusStyles[sensor.status] ?? statusStyles.normal}
        ${active ? 'ring-4 ring-gray-900/15 scale-110' : 'hover:scale-105'}`}
    >
      <div className="flex items-center gap-2 px-4 py-2.5">
        <Icon className="w-4 h-4" />
        <span className="text-xs font-black">{sensor.id}</span>
      </div>
    </button>
  )
}

const HiveModel3D = ({ ruche, hivePose }) => {
  const sceneTransform = `
    translate(-50%, -50%)
    perspective(1000px)
    rotateX(${hivePose?.rotateX ?? -12}deg)
    rotateY(${hivePose?.rotateY ?? -24}deg)
    rotateZ(${hivePose?.rotateZ ?? -2}deg)
  `

  const statusGlow = {
    normal: '0 34px 70px rgba(16,185,129,.22)',
    warning: '0 34px 70px rgba(245,158,11,.26)',
    critical: '0 34px 70px rgba(239,68,68,.28)',
    offline: '0 34px 70px rgba(100,116,139,.18)',
  }[ruche.status]

  return (
    <div
      className="absolute h-[360px] w-[420px]"
      style={{
        left: `${hivePose?.x ?? 50}%`,
        top: `${hivePose?.y ?? 54}%`,
        transform: sceneTransform,
        transformStyle: 'preserve-3d',
        zIndex: 10,
      }}
    >
      <div
        className="absolute left-1/2 top-[104%] h-16 w-[78%] -translate-x-1/2 rounded-[50%] bg-emerald-950/15 blur-lg"
        style={{ transform: 'translateX(-50%) rotateX(76deg) translateZ(-120px)' }}
      />

      <div
        className="absolute left-[82px] top-[250px] h-[86px] w-[34px] rounded-b-lg bg-gradient-to-b from-amber-700 to-amber-900 shadow-lg"
        style={{ transform: 'translateZ(20px) rotateX(-3deg)' }}
      />
      <div
        className="absolute left-[294px] top-[250px] h-[86px] w-[34px] rounded-b-lg bg-gradient-to-b from-amber-700 to-amber-900 shadow-lg"
        style={{ transform: 'translateZ(-42px) rotateX(-3deg)' }}
      />

      <div
        className="absolute left-[54px] top-[224px] h-[34px] w-[300px] rounded-xl border border-amber-300 bg-gradient-to-r from-yellow-200 via-amber-100 to-yellow-300 shadow-xl"
        style={{ transform: 'translateZ(92px) rotateX(72deg)', transformOrigin: 'top center' }}
      />

      <div
        className="absolute left-[70px] top-[82px] h-[210px] w-[250px] rounded-[18px] border-2 border-amber-600 bg-[#d99a45]"
        style={{
          transform: 'translateZ(82px)',
          boxShadow: statusGlow,
          backgroundImage: `
            linear-gradient(100deg, rgba(255,255,255,.34), rgba(255,255,255,0) 34%),
            repeating-linear-gradient(0deg, rgba(110,62,18,.16) 0 2px, transparent 2px 35px),
            repeating-linear-gradient(90deg, rgba(120,70,20,.18) 0 1px, transparent 1px 22px),
            linear-gradient(135deg, #f2c36f 0%, #d9963f 55%, #b96d24 100%)
          `,
        }}
      >
        <div className="absolute inset-0 rounded-[16px] bg-gradient-to-br from-white/35 via-transparent to-amber-900/12" />
        <div className="absolute left-11 top-43 h-4 w-28 rounded-full bg-amber-900/22 shadow-inner" />
        <div className="absolute left-11 top-[88px] h-4 w-28 rounded-full bg-amber-900/20 shadow-inner" />
        <div className="absolute left-11 top-[134px] h-4 w-28 rounded-full bg-amber-900/18 shadow-inner" />
        <div className="absolute right-6 top-5 grid grid-cols-6 gap-1 opacity-45">
          {Array.from({ length: 18 }).map((_, i) => (
            <span key={i} className="h-1.5 w-1.5 rounded-full bg-amber-900" />
          ))}
        </div>
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white bg-white px-5 py-2 text-sm font-black text-gray-700 shadow-lg">
          {ruche.name}
        </div>
      </div>

      <div
        className="absolute left-[320px] top-[94px] h-[210px] w-[82px] rounded-r-[18px] border-2 border-l-0 border-amber-700 bg-[#c98434]"
        style={{
          transform: 'rotateY(82deg) translateZ(40px)',
          transformOrigin: 'left center',
          backgroundImage: `
            linear-gradient(90deg, rgba(255,255,255,.18), transparent),
            repeating-linear-gradient(0deg, rgba(90,48,14,.18) 0 2px, transparent 2px 35px),
            linear-gradient(135deg, #d99a45 0%, #b96d24 100%)
          `,
        }}
      />

      <div
        className="absolute left-[44px] top-[42px] h-[96px] w-[318px] rounded-t-[18px] border-2 border-emerald-700 bg-gradient-to-br from-lime-300 via-green-400 to-emerald-600"
        style={{
          transform: 'rotateX(62deg) translateZ(112px)',
          transformOrigin: 'bottom center',
          boxShadow: '0 18px 36px rgba(34,197,94,.28)',
          backgroundImage: `
            repeating-linear-gradient(90deg, rgba(20,83,45,.35) 0 3px, transparent 3px 40px),
            linear-gradient(135deg, #bef264, #22c55e 58%, #15803d)
          `,
        }}
      />

      <div
        className="absolute left-[35px] top-[90px] h-[34px] w-[338px] rounded-lg border border-emerald-700 bg-gradient-to-r from-lime-200 via-green-400 to-emerald-600"
        style={{
          transform: 'translateZ(126px)',
          backgroundImage: 'linear-gradient(135deg, #d9f99d, #22c55e 65%, #15803d)',
        }}
      />

      <div
        className="absolute left-[62px] top-[56px] h-[74px] w-[292px]"
        style={{
          transform: 'translateZ(110px)',
          clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
          background: 'linear-gradient(135deg, #f1c57a, #c98639)',
          border: '2px solid rgba(146,64,14,.55)',
        }}
      />
    </div>
  )
}

const TwinHiveCanvas = ({ ruche, hivePose, sensors, selectedSensorId, onSelectSensor, onMoveSensor, onMoveHive, onRotateHive }) => {
  const hiveDragRef = useRef(null)

  const onHivePointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    hiveDragRef.current = {
      x: event.clientX,
      y: event.clientY,
      mode: event.shiftKey ? 'move' : 'rotate',
    }
  }

  const onHivePointerMove = (event) => {
    if (!hiveDragRef.current) return
    const rawDx = event.clientX - hiveDragRef.current.x
    const rawDy = event.clientY - hiveDragRef.current.y
    const mode = hiveDragRef.current.mode
    const dx = rawDx / 8
    const dy = rawDy / 8
    hiveDragRef.current = { x: event.clientX, y: event.clientY, mode }
    if (mode === 'move') {
      onMoveHive?.(dx, dy)
    } else {
      onRotateHive?.(rawDx / 4, rawDy / 4)
    }
  }

  const onHivePointerUp = () => {
    hiveDragRef.current = null
  }

  return (
    <div className="relative min-h-[540px] overflow-hidden rounded-2xl border border-gray-100 bg-gradient-to-br from-[#fffdf4] via-[#fffaf0] to-[#f1fff1] shadow-sm">
      <div className="absolute inset-0 opacity-50"
           style={{ backgroundImage: 'radial-gradient(circle at 20% 20%, #fef3c7 0, transparent 28%), radial-gradient(circle at 80% 0%, #dcfce7 0, transparent 25%)' }} />

      <div
        className="absolute inset-[72px_80px_72px_80px] cursor-grab select-none active:cursor-grabbing"
        onPointerDown={onHivePointerDown}
        onPointerMove={onHivePointerMove}
        onPointerUp={onHivePointerUp}
      >
        <HiveModel3D ruche={ruche} hivePose={hivePose} />
      </div>

      {sensors.map((sensor) => (
        <SensorNode
          key={sensor.id}
          sensor={sensor}
          active={selectedSensorId === sensor.id}
          onSelect={onSelectSensor}
          onMove={onMoveSensor}
        />
      ))}

      <div className="absolute bottom-4 left-4 rounded-2xl border border-white/80 bg-white/80 px-4 py-3 backdrop-blur">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">Moteur 3D leger</p>
        <p className="text-xs text-gray-500 mt-1">Glissez la scene pour tourner la ruche. Shift + glisser pour la deplacer.</p>
      </div>
    </div>
  )
}

export default TwinHiveCanvas
