import React from 'react'

const labels = {
  normal: 'Normal',
  warning: 'Suspect',
  critical: 'Critique',
  offline: 'Hors ligne',
}

const colors = {
  normal: 'bg-emerald-100 text-emerald-700',
  warning: 'bg-amber-100 text-amber-700',
  critical: 'bg-red-100 text-red-700',
  offline: 'bg-gray-100 text-gray-600',
}

const SensorInspector = ({ selectedSensor, sensors }) => {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">Capteur selectionne</p>
            <h2 className="mt-1 text-xl font-black text-gray-900">{selectedSensor?.id ?? '--'}</h2>
            <p className="text-sm text-gray-400">{selectedSensor?.label}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${colors[selectedSensor?.status] ?? colors.normal}`}>
            {labels[selectedSensor?.status] ?? 'Normal'}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-gray-50 p-3">
            <p className="text-xs text-gray-400">Valeur</p>
            <p className="mt-1 text-2xl font-black text-gray-900">{selectedSensor?.displayValue ?? '--'}</p>
          </div>
          <div className="rounded-xl bg-gray-50 p-3">
            <p className="text-xs text-gray-400">Position</p>
            <p className="mt-1 text-sm font-bold text-gray-700">
              x {Math.round(selectedSensor?.position?.x ?? 0)} / y {Math.round(selectedSensor?.position?.y ?? 0)} / z {selectedSensor?.position?.z ?? 0}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">Capteurs logiques</p>
        <div className="mt-4 flex flex-col gap-2">
          {sensors.map((sensor) => (
            <div key={sensor.id} className="flex items-center justify-between rounded-xl border border-gray-100 px-3 py-2">
              <div>
                <p className="text-sm font-bold text-gray-800">{sensor.id}</p>
                <p className="text-xs text-gray-400">{sensor.label}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-black text-gray-900">{sensor.displayValue}</p>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${colors[sensor.status] ?? colors.normal}`}>
                  {labels[sensor.status] ?? 'Normal'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default SensorInspector
