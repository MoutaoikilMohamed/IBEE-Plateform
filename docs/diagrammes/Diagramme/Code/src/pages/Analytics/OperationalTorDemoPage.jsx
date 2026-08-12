import React from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BatteryCharging,
  CheckCircle2,
  Clock3,
  Crosshair,
  DoorClosed,
  MapPinCheck,
  Power,
  Radio,
  ShieldCheck,
} from 'lucide-react'

const TOR_SIGNALS = [
  {
    code: 'HIVE_AT_REFERENCE',
    label: 'Position de référence',
    description: 'La référence magnétique de la ruche est détectée.',
    value: true,
    valueLabel: 'Détectée',
    state: 'NORMAL',
    acquisition: 'OK',
    observedAt: '10:42:18',
    Icon: Crosshair,
  },
  {
    code: 'LID_CLOSED',
    label: 'Couvercle',
    description: 'Le contact TOR confirme que le couvercle est fermé.',
    value: true,
    valueLabel: 'Fermé',
    state: 'NORMAL',
    acquisition: 'OK',
    observedAt: '10:42:18',
    Icon: DoorClosed,
  },
  {
    code: 'MAIN_POWER_PRESENT',
    label: 'Alimentation principale',
    description: 'La source principale ne fournit actuellement aucune tension.',
    value: false,
    valueLabel: 'Absente',
    state: 'DEGRADED',
    acquisition: 'OK',
    observedAt: '10:42:17',
    Icon: Power,
  },
  {
    code: 'BACKUP_POWER_AVAILABLE',
    label: 'Alimentation de secours',
    description: 'La batterie de secours est disponible pour maintenir le système.',
    value: true,
    valueLabel: 'Disponible',
    state: 'NORMAL',
    acquisition: 'OK',
    observedAt: '10:42:17',
    Icon: BatteryCharging,
  },
  {
    code: 'INSIDE_GEOFENCE',
    label: 'Zone autorisée',
    description: 'La position calculée reste dans la géofence configurée.',
    value: true,
    valueLabel: 'À l’intérieur',
    state: 'NORMAL',
    acquisition: 'OK',
    observedAt: '10:42:16',
    Icon: MapPinCheck,
  },
]

const STATE_STYLES = {
  NORMAL: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    icon: 'bg-emerald-50 text-emerald-600',
    dot: 'bg-emerald-500',
  },
  DEGRADED: {
    badge: 'bg-amber-50 text-amber-700 border-amber-100',
    icon: 'bg-amber-50 text-amber-600',
    dot: 'bg-amber-500',
  },
}

function TorSignalCard({ signal }) {
  const style = STATE_STYLES[signal.state]
  const Icon = signal.Icon

  return (
    <article className="min-w-0 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${style.icon}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${style.badge}`}>
          {signal.state}
        </span>
      </div>

      <div className="mt-5">
        <p className="break-all font-mono text-[10px] font-semibold text-gray-400">{signal.code}</p>
        <h2 className="mt-1 text-base font-bold text-gray-900">{signal.label}</h2>
        <p className="mt-2 min-h-10 text-xs leading-5 text-gray-500">{signal.description}</p>
      </div>

      <div className="mt-5 border-t border-gray-100 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase text-gray-400">Valeur TOR</p>
            <p className="mt-1 text-2xl font-black text-gray-900">{signal.value ? '1' : '0'}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase text-gray-400">Interprétation</p>
            <p className="mt-1 text-sm font-bold text-gray-800">{signal.valueLabel}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2.5 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-gray-600">
            <span className={`h-2 w-2 rounded-full ${style.dot}`} />
            Acquisition {signal.acquisition}
          </span>
          <span className="flex items-center gap-1 text-gray-400">
            <Clock3 className="h-3.5 w-3.5" />
            {signal.observedAt}
          </span>
        </div>
      </div>
    </article>
  )
}

export default function OperationalTorDemoPage() {
  const navigate = useNavigate()
  const { apiculteurId, hiveId } = useParams()
  const normalCount = TOR_SIGNALS.filter((signal) => signal.state === 'NORMAL').length

  return (
    <div className="h-full overflow-y-auto bg-[#FDFAF4]">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-5 p-4 lg:p-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <button
              type="button"
              onClick={() => navigate(`/apiculteurs/${apiculteurId}/gestion/${hiveId}`)}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50"
              title="Retour à la ruche"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-500">
                Démonstration statique
              </p>
              <h1 className="mt-1 text-2xl font-black text-gray-950">Capteurs TOR · Ruche {hiveId}</h1>
              <p className="mt-1 text-sm text-gray-500">
                Instantané opérationnel des cinq entrées binaires de la ruche.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-600">
            <Radio className="h-4 w-4 text-emerald-500" />
            Données locales de démonstration
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-gray-400">État opérationnel</p>
            <div className="mt-2 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-amber-500" />
              <strong className="text-lg text-amber-600">DEGRADED</strong>
            </div>
          </div>
          <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-gray-400">Signaux normaux</p>
            <p className="mt-2 text-2xl font-black text-gray-900">{normalCount} / {TOR_SIGNALS.length}</p>
          </div>
          <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-gray-400">Acquisitions valides</p>
            <div className="mt-2 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <strong className="text-lg text-gray-900">5 / 5</strong>
            </div>
          </div>
          <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-gray-400">Dernier cycle</p>
            <p className="mt-2 text-lg font-black text-gray-900">10:42:18</p>
            <p className="mt-1 text-[11px] text-gray-400">Séquence 731 · BOOT-0042</p>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Tableau de bord des signaux</h2>
              <p className="mt-0.5 text-xs text-gray-400">Valeurs booléennes interprétées localement pour la démonstration.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {TOR_SIGNALS.map((signal) => <TorSignalCard key={signal.code} signal={signal} />)}
          </div>
        </section>
      </div>
    </div>
  )
}
