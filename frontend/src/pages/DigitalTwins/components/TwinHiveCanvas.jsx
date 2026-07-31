import React, { useRef } from 'react';
import { Battery, DoorOpen, Droplets, Gauge, Layers3, Move3D, Radio, Scale, Thermometer } from 'lucide-react';
import { project25D } from '../hooks/useTwinEngine';

const statusStyles = {
  normal: 'bg-emerald-500 border-emerald-200 text-white shadow-[0_18px_32px_rgba(16,185,129,0.28)]',
  warning: 'bg-amber-500 border-amber-200 text-white shadow-[0_18px_32px_rgba(245,158,11,0.28)]',
  critical: 'bg-red-500 border-red-200 text-white shadow-[0_18px_32px_rgba(239,68,68,0.30)]',
  offline: 'bg-slate-400 border-slate-200 text-white shadow-[0_18px_32px_rgba(148,163,184,0.26)]',
};

const icons = {
  temperature: Thermometer,
  humidity: Droplets,
  weight: Scale,
  battery: Battery,
  door: DoorOpen,
};

function StageBadge({ label, tone }) {
  const tones = {
    normal: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    critical: 'border-red-200 bg-red-50 text-red-700',
    offline: 'border-slate-200 bg-slate-100 text-slate-600',
  };
  return <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${tones[tone]}`}>{label}</span>;
}

function SensorNode({ sensor, active, onSelect, onMove }) {
  const dragRef = useRef(null);
  const Icon = icons[sensor.type] ?? Gauge;
  const style = project25D(sensor.position);

  const onPointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY };
    onSelect(sensor.id);
  };

  const onPointerMove = (event) => {
    if (!dragRef.current) return;
    const dx = (event.clientX - dragRef.current.x) / 4;
    const dy = (event.clientY - dragRef.current.y) / 4;
    dragRef.current = { x: event.clientX, y: event.clientY };
    onMove(sensor.id, dx, dy);
  };

  return (
    <button
      type="button"
      style={style}
      onClick={() => onSelect(sensor.id)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => { dragRef.current = null; }}
      className={`absolute rounded-[20px] border-[5px] px-3 py-2 text-left transition-all cursor-grab active:cursor-grabbing ${statusStyles[sensor.status] || statusStyles.normal} ${active ? 'ring-4 ring-slate-900/12 scale-105' : 'hover:scale-[1.03]'}`}
    >
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 flex-shrink-0" />
        <div>
          <p className="text-xs font-black leading-none tracking-wide">{sensor.id}</p>
          <p className="mt-1 text-[11px] opacity-85">{sensor.displayValue || '--'}</p>
        </div>
      </div>
    </button>
  );
}

function HiveBody({ ruche, hivePose }) {
  const sceneTransform = `translate(-50%, -50%) perspective(1100px) rotateX(${hivePose?.rotateX ?? -10}deg) rotateY(${hivePose?.rotateY ?? -18}deg) rotateZ(${hivePose?.rotateZ ?? 0}deg)`;
  const glow = {
    normal: '0 34px 72px rgba(16,185,129,0.16)',
    warning: '0 34px 72px rgba(245,158,11,0.18)',
    critical: '0 34px 72px rgba(239,68,68,0.18)',
    offline: '0 34px 72px rgba(148,163,184,0.14)',
  }[ruche.status];

  return (
    <div
      className="absolute h-[380px] w-[430px]"
      style={{
        left: `${hivePose?.x ?? 50}%`,
        top: `${hivePose?.y ?? 56}%`,
        transform: sceneTransform,
        transformStyle: 'preserve-3d',
        zIndex: 10,
      }}
    >
      <div className="absolute left-1/2 top-[106%] h-16 w-[76%] -translate-x-1/2 rounded-[50%] bg-slate-950/10 blur-lg" style={{ transform: 'translateX(-50%) rotateX(76deg) translateZ(-120px)' }} />

      <div className="absolute left-[76px] top-[278px] h-[84px] w-[34px] rounded-b-lg bg-gradient-to-b from-amber-700 to-amber-900 shadow-lg" style={{ transform: 'translateZ(22px)' }} />
      <div className="absolute left-[304px] top-[278px] h-[84px] w-[34px] rounded-b-lg bg-gradient-to-b from-amber-700 to-amber-900 shadow-lg" style={{ transform: 'translateZ(-42px)' }} />
      <div className="absolute left-[50px] top-[246px] h-[36px] w-[320px] rounded-xl border border-amber-300 bg-gradient-to-r from-yellow-200 via-amber-100 to-yellow-300 shadow-xl" style={{ transform: 'translateZ(94px) rotateX(72deg)', transformOrigin: 'top center' }} />

      <div
        className="absolute left-[76px] top-[98px] h-[220px] w-[258px] rounded-[20px] border-2 border-amber-600 bg-[#d99a45]"
        style={{
          transform: 'translateZ(84px)',
          boxShadow: glow,
          backgroundImage: 'linear-gradient(100deg, rgba(255,255,255,.34), rgba(255,255,255,0) 34%), repeating-linear-gradient(0deg, rgba(110,62,18,.16) 0 2px, transparent 2px 35px), repeating-linear-gradient(90deg, rgba(120,70,20,.18) 0 1px, transparent 1px 22px), linear-gradient(135deg, #f2c36f 0%, #d9963f 55%, #b96d24 100%)',
        }}
      >
        <div className="absolute inset-0 rounded-[18px] bg-gradient-to-br from-white/35 via-transparent to-amber-900/12" />
        <div className="absolute left-11 top-[86px] h-4 w-28 rounded-full bg-amber-900/20 shadow-inner" />
        <div className="absolute left-11 top-[132px] h-4 w-28 rounded-full bg-amber-900/18 shadow-inner" />
        <div className="absolute left-11 top-[178px] h-4 w-28 rounded-full bg-amber-900/16 shadow-inner" />
        <div className="absolute right-6 top-5 grid grid-cols-6 gap-1 opacity-45">
          {Array.from({ length: 18 }).map((_, i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-amber-900" />)}
        </div>
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white bg-white px-5 py-2 text-sm font-black text-slate-700 shadow-lg">{ruche.name}</div>
      </div>

      <div
        className="absolute left-[334px] top-[110px] h-[220px] w-[84px] rounded-r-[20px] border-2 border-l-0 border-amber-700 bg-[#c98434]"
        style={{ transform: 'rotateY(82deg) translateZ(40px)', transformOrigin: 'left center', backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,.18), transparent), repeating-linear-gradient(0deg, rgba(90,48,14,.18) 0 2px, transparent 2px 35px), linear-gradient(135deg, #d99a45 0%, #b96d24 100%)' }}
      />

      <div className="absolute left-[44px] top-[52px] h-[104px] w-[334px] rounded-t-[20px] border-2 border-emerald-700 bg-gradient-to-br from-lime-300 via-green-400 to-emerald-600" style={{ transform: 'rotateX(62deg) translateZ(112px)', transformOrigin: 'bottom center', boxShadow: '0 18px 36px rgba(34,197,94,.28)', backgroundImage: 'repeating-linear-gradient(90deg, rgba(20,83,45,.35) 0 3px, transparent 3px 40px), linear-gradient(135deg, #bef264, #22c55e 58%, #15803d)' }} />
      <div className="absolute left-[34px] top-[101px] h-[36px] w-[354px] rounded-lg border border-emerald-700 bg-gradient-to-r from-lime-200 via-green-400 to-emerald-600" style={{ transform: 'translateZ(126px)', backgroundImage: 'linear-gradient(135deg, #d9f99d, #22c55e 65%, #15803d)' }} />
      <div className="absolute left-[70px] top-[66px] h-[76px] w-[302px]" style={{ transform: 'translateZ(110px)', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)', background: 'linear-gradient(135deg, #f1c57a, #c98639)', border: '2px solid rgba(146,64,14,.55)' }} />
    </div>
  );
}

export default function TwinHiveCanvas({
  ruche,
  hivePose,
  sensors,
  selectedSensorId,
  onSelectSensor,
  onMoveSensor,
  onMoveHive,
  onRotateHive,
  signalCount = 0,
}) {
  const hiveDragRef = useRef(null);

  const onHivePointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    hiveDragRef.current = { x: event.clientX, y: event.clientY, mode: event.shiftKey ? 'move' : 'rotate' };
  };

  const onHivePointerMove = (event) => {
    if (!hiveDragRef.current) return;
    const rawDx = event.clientX - hiveDragRef.current.x;
    const rawDy = event.clientY - hiveDragRef.current.y;
    const mode = hiveDragRef.current.mode;
    hiveDragRef.current = { x: event.clientX, y: event.clientY, mode };
    if (mode === 'move') onMoveHive?.(rawDx / 8, rawDy / 8);
    else onRotateHive?.(rawDx / 4, rawDy / 4);
  };

  return (
    <section className="relative min-h-[720px] overflow-hidden rounded-[30px] border border-slate-100 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Scène de supervision</p>
          <h3 className="mt-1 text-xl font-bold text-slate-900">Vue visuelle des capteurs projetés</h3>
          <p className="mt-1 text-sm text-slate-500">Sélectionnez un capteur pour lire son détail, ou faites pivoter la scène pour mieux lire la configuration.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StageBadge label="Normal" tone="normal" />
          <StageBadge label="Attention" tone="warning" />
          <StageBadge label="Critique" tone="critical" />
          <StageBadge label="Hors ligne" tone="offline" />
        </div>
      </div>

      <div className="relative min-h-[640px] bg-[linear-gradient(90deg,#fff8ea_0%,#fffdf7_48%,#f2fff3_100%)]">
        <div className="absolute inset-0 opacity-70" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.22) 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
        <div className="absolute left-5 top-5 z-20 w-40 rounded-[24px] border border-slate-100 bg-white/90 p-4 shadow-sm backdrop-blur">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Signaux observés</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{signalCount}</p>
          <p className="mt-1 text-xs text-slate-500">capteurs logiques visibles</p>
          <div className="mt-4 space-y-2 text-xs text-slate-500">
            <div className="flex items-center gap-2"><Layers3 className="h-3.5 w-3.5 text-amber-500" /> Vue simplifiée métier</div>
            <div className="flex items-center gap-2"><Radio className="h-3.5 w-3.5 text-emerald-500" /> Projection lue périodiquement</div>
          </div>
        </div>

        <div className="absolute right-5 top-5 z-20 w-52 rounded-[24px] border border-slate-100 bg-white/90 p-4 shadow-sm backdrop-blur">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Mode apiculteur</p>
          <p className="mt-2 text-sm font-bold text-slate-800">Lecture proche du Twin superviseur</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">Conçue pour consulter la ruche sans coordination technique ni simulation de panne.</p>
        </div>

        <div className="absolute inset-[72px_24px_24px_24px] select-none cursor-grab active:cursor-grabbing" onPointerDown={onHivePointerDown} onPointerMove={onHivePointerMove} onPointerUp={() => { hiveDragRef.current = null; }}>
          <HiveBody ruche={ruche} hivePose={hivePose} />
        </div>

        {sensors.map((sensor) => (
          <SensorNode key={sensor.id} sensor={sensor} active={selectedSensorId === sensor.id} onSelect={onSelectSensor} onMove={onMoveSensor} />
        ))}

        <div className="absolute bottom-5 left-5 z-20 rounded-[22px] border border-slate-100 bg-white/90 px-4 py-3 text-xs text-slate-600 shadow-sm backdrop-blur">
          <div className="flex items-center gap-2 text-slate-800"><Move3D className="h-4 w-4 text-amber-500" /><span className="font-semibold">Interaction scène</span></div>
          <p className="mt-2">Glisser pour tourner la ruche. Maintenir <b>Shift</b> et glisser pour la déplacer.</p>
        </div>
      </div>
    </section>
  );
}
