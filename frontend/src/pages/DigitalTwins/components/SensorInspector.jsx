import React from 'react';
import { Battery, DoorOpen, Droplets, Gauge, Scale, Thermometer, CheckCircle2, AlertTriangle, WifiOff } from 'lucide-react';

const labels = {
  normal: 'Normal',
  warning: 'Attention',
  critical: 'Critique',
  offline: 'Hors ligne',
};

const colors = {
  normal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  critical: 'bg-red-50 text-red-700 border-red-200',
  offline: 'bg-slate-100 text-slate-600 border-slate-200',
};

const icons = {
  temperature: Thermometer,
  humidity: Droplets,
  weight: Scale,
  battery: Battery,
  door: DoorOpen,
};

const stateIcons = {
  normal: CheckCircle2,
  warning: AlertTriangle,
  critical: AlertTriangle,
  offline: WifiOff,
};

function Cell({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-[#fafbfc] p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">{label}</p>
      <p className="mt-2 text-sm font-semibold text-slate-800">{value}</p>
    </div>
  );
}

export default function SensorInspector({ selectedSensor, sensors, compact = false }) {
  const Icon = icons[selectedSensor?.type] ?? Gauge;
  const StateIcon = stateIcons[selectedSensor?.status] ?? CheckCircle2;

  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-slate-100 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Capteur sélectionné</p>
              <h3 className="mt-1 truncate text-[28px] font-bold leading-none text-slate-900">{selectedSensor?.id || '--'}</h3>
              <p className="mt-1 text-sm text-slate-400">{selectedSensor?.label || 'Capteur logique'}</p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${colors[selectedSensor?.status] || colors.normal}`}>
            <StateIcon className="h-3.5 w-3.5" />
            {labels[selectedSensor?.status] || 'Normal'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Cell label="Valeur courante" value={selectedSensor?.displayValue ?? '--'} />
          <Cell label="Position" value={`x ${Math.round(selectedSensor?.position?.x ?? 0)} / y ${Math.round(selectedSensor?.position?.y ?? 0)} / z ${selectedSensor?.position?.z ?? 0}`} />
          <Cell label="Type" value={selectedSensor?.type ?? '--'} />
          <Cell label="État logique" value={labels[selectedSensor?.status] ?? 'Normal'} />
        </div>
      </section>

      <section className="rounded-[24px] border border-slate-100 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Capteurs logiques</p>
            <p className="mt-1 text-sm text-slate-500">Lecture synthétique des capteurs présents dans la scène.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">{sensors.length}</span>
        </div>

        <div className="mt-4 space-y-2.5">
          {sensors.map((sensor) => {
            const ItemIcon = icons[sensor.type] ?? Gauge;
            const ItemStateIcon = stateIcons[sensor.status] ?? CheckCircle2;
            return (
              <div key={sensor.id} className="rounded-2xl border border-slate-100 bg-[#fafbfc] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-white text-slate-600 shadow-sm">
                      <ItemIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">{sensor.id}</p>
                      <p className="text-xs text-slate-400">{sensor.label}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900">{sensor.displayValue}</p>
                    <span className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${colors[sensor.status] || colors.normal}`}>
                      <ItemStateIcon className="h-3 w-3" />
                      {labels[sensor.status] || 'Normal'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!compact && (
          <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-700">
            Conseil : commencez par le capteur mis en surbrillance dans la scène pour comprendre plus rapidement l’état courant de la ruche.
          </div>
        )}
      </section>
    </div>
  );
}
