import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, Clock, Database, GitBranch, MessageSquare } from 'lucide-react'
import { useDigitalTwin } from './hooks/useDigitalTwin'
import { useTwinEngine } from './hooks/useTwinEngine'
import TwinHiveCanvas from './components/TwinHiveCanvas'
import SensorInspector from './components/SensorInspector'

const statusLabel = {
  normal: 'Normal',
  warning: 'Suspect',
  critical: 'Critique',
  offline: 'Hors ligne',
}

const statusClass = {
  normal: 'bg-emerald-100 text-emerald-700',
  warning: 'bg-amber-100 text-amber-700',
  critical: 'bg-red-100 text-red-700',
  offline: 'bg-gray-100 text-gray-600',
}

const MetricTile = ({ icon: Icon, label, value }) => (
  <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-400">{label}</p>
        <p className="truncate text-sm font-black text-gray-900">{value}</p>
      </div>
    </div>
  </div>
)

const formatTime = (value) => {
  if (!value) return '--'
  return new Date(value).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}

const DigitalTwinPage = () => {
  const navigate = useNavigate()
  const { apiculteurId, hives, selectedHiveId, isLoading, isError, twin } = useDigitalTwin()
  const { ruche, hivePose, sensors, selectedSensor, selectedSensorId, setSelectedSensorId, moveSensor, moveHive, rotateHive } = useTwinEngine({
    hive: twin?.hive,
    latest: twin?.latest,
    thresholds: twin?.thresholds,
  })

  const base = `/apiculteurs/${apiculteurId}`

  if (isLoading) {
    return <div className="h-full bg-[#FDFAF4] p-6 text-sm text-gray-400">Chargement du jumeau numerique...</div>
  }

  if (isError || !selectedHiveId) {
    return <div className="h-full bg-[#FDFAF4] p-6 text-sm text-red-500">Impossible de charger le jumeau numerique.</div>
  }

  return (
    <div className="h-full overflow-y-auto bg-[#FDFAF4] p-4 lg:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(`${base}/dashboard`)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-500">Digital Twin</p>
            <h1 className="text-2xl font-black text-gray-900">{ruche.name}</h1>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusClass[ruche.status]}`}>
            {statusLabel[ruche.status]}
          </span>
        </div>

        <select
          value={selectedHiveId}
          onChange={(event) => navigate(`${base}/digital-twin/${event.target.value}`)}
          className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 outline-none focus:border-amber-400"
        >
          {hives.map((hive) => (
            <option key={hive.id} value={hive.id}>{hive.name}</option>
          ))}
        </select>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-4">
        <MetricTile icon={Clock} label="Derniere mesure" value={formatTime(twin?.latest?.ts)} />
        <MetricTile icon={GitBranch} label="Source logique" value="ChirpStack / Adapter" />
        <MetricTile icon={Activity} label="Decision validation" value={ruche.status === 'critical' ? 'SUSPICIOUS' : 'ACCEPTED'} />
        <MetricTile icon={Database} label="Mesures historiques" value={twin?.history?.length ?? 0} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <TwinHiveCanvas
          ruche={ruche}
          hivePose={hivePose}
          sensors={sensors}
          selectedSensorId={selectedSensorId}
          onSelectSensor={setSelectedSensorId}
          onMoveSensor={moveSensor}
          onMoveHive={moveHive}
          onRotateHive={rotateHive}
        />
        <SensorInspector selectedSensor={selectedSensor} sensors={sensors} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">Mini historique</p>
          <div className="mt-4 flex h-32 items-end gap-1">
            {(twin?.history ?? []).slice(-32).map((point, index) => {
              const value = Math.max(8, Math.min(100, ((point.temperature_c ?? 25) / 50) * 100))
              return (
                <div
                  key={`${point.ts}-${index}`}
                  className="flex-1 rounded-t-lg bg-gradient-to-t from-amber-500 to-yellow-300"
                  style={{ height: `${value}%` }}
                  title={`${formatTime(point.ts)} - ${point.temperature_c ?? '--'}°C`}
                />
              )
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-amber-500" />
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">Annotations terrain</p>
          </div>
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              Technicien : verifier le capteur {selectedSensor?.id} lors de la prochaine inspection.
            </div>
            <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
              Systeme : etat du jumeau mis a jour depuis la derniere mesure valide.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DigitalTwinPage
