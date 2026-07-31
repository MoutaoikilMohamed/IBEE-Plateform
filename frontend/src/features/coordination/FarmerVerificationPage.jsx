import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Send,
  ShieldCheck,
  AlertTriangle,
  Clock3,
  FileText,
  MessageSquare,
  CheckCheck,
} from 'lucide-react';
import {
  acknowledgeLocalVerification,
  declareLocalVerification,
  getMyLocalVerification,
} from '../../api/incidentCoordination';
import { useFarmerVerifications } from './useCoordination';
import ContextConversation from './ContextConversation';

const statusTone = {
  REQUESTED: 'bg-amber-50 text-amber-700 border-amber-200',
  ACKNOWLEDGED: 'bg-blue-50 text-blue-700 border-blue-200',
  DECLARED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const resultTone = {
  CONFORME: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ANOMALIE_CONSTATEE: 'bg-red-50 text-red-700 border-red-200',
  NON_VERIFIABLE: 'bg-slate-100 text-slate-600 border-slate-200',
};

const LabelValue = ({ label, value }) => (
  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">{label}</p>
    <p className="mt-2 text-sm font-semibold text-slate-800">{value || '—'}</p>
  </div>
);

export default function FarmerVerificationPage() {
  const verificationData = useFarmerVerifications();
  const [selectedReference, setSelectedReference] = useState(null);
  const [detail, setDetail] = useState(null);
  const [note, setNote] = useState('');
  const [outcomes, setOutcomes] = useState({});

  const selected = verificationData.items.find((item) => item.reference === selectedReference) || verificationData.items[0];

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    getMyLocalVerification(selected.reference)
      .then((payload) => {
        setDetail(payload);
        setNote(payload.declaration?.general_note || '');
        setOutcomes(
          Object.fromEntries((payload.items || []).map((item) => [item.id, payload.declaration?.responses?.find((r) => r.item_id === item.id)?.outcome || 'CONFORME'])),
        );
      })
      .catch(() => setDetail(null));
  }, [selected?.reference]);

  const run = async (label, action) => {
    try {
      await verificationData.run(label, action);
      if (selected) setDetail(await getMyLocalVerification(selected.reference));
    } catch {
      /* error rendered below */
    }
  };

  const overallResult = useMemo(() => {
    const values = Object.values(outcomes);
    if (values.includes('ANOMALIE_CONSTATEE')) return 'ANOMALIE_CONSTATEE';
    if (values.includes('NON_VERIFIABLE')) return 'NON_VERIFIABLE';
    return 'CONFORME';
  }, [outcomes]);

  const declare = () =>
    run(`declare-${detail.reference}`, () =>
      declareLocalVerification(detail.reference, {
        overall_result: overallResult,
        general_note: note || null,
        verified_at: new Date().toISOString(),
        responses: detail.items.map((item) => ({
          item_id: item.id,
          outcome: outcomes[item.id] || 'CONFORME',
        })),
      }),
    );

  const requestedCount = verificationData.items.filter((item) => item.status === 'REQUESTED').length;
  const acknowledgedCount = verificationData.items.filter((item) => item.status === 'ACKNOWLEDGED').length;
  const declaredCount = verificationData.items.filter((item) => item.status === 'DECLARED').length;

  return (
    <div className="h-full overflow-y-auto bg-[linear-gradient(180deg,_#fffdf9_0%,_#fffaf4_100%)] p-4 sm:p-5 lg:p-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <section className="rounded-[28px] border border-amber-100 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-600">Vérifications locales</p>
              <h1 className="mt-2 text-2xl md:text-3xl font-bold text-slate-900">Demandes de terrain</h1>
              <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                Votre déclaration constitue une preuve humaine transmise au superviseur. Elle éclaire la décision sans modifier directement l’état opérationnel de la ruche.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-[280px] lg:w-[420px]">
              <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3">
                <div className="flex items-center gap-2 text-amber-700"><Clock3 className="h-4 w-4" /><span className="text-[11px] font-semibold uppercase tracking-[0.16em]">À traiter</span></div>
                <p className="mt-2 text-2xl font-bold text-slate-900">{requestedCount}</p>
                <p className="text-xs text-slate-500 mt-1">demandes reçues</p>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3">
                <div className="flex items-center gap-2 text-blue-700"><Eye className="h-4 w-4" /><span className="text-[11px] font-semibold uppercase tracking-[0.16em]">En cours</span></div>
                <p className="mt-2 text-2xl font-bold text-slate-900">{acknowledgedCount}</p>
                <p className="text-xs text-slate-500 mt-1">vérifications prises en compte</p>
              </div>
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2 text-emerald-700"><CheckCheck className="h-4 w-4" /><span className="text-[11px] font-semibold uppercase tracking-[0.16em]">Déclarées</span></div>
                <p className="mt-2 text-2xl font-bold text-slate-900">{declaredCount}</p>
                <p className="text-xs text-slate-500 mt-1">preuves déjà transmises</p>
              </div>
            </div>
          </div>
        </section>

        {verificationData.error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-600" role="alert">
            {typeof verificationData.error === 'string' ? verificationData.error : 'Une erreur est survenue.'}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="rounded-[28px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Boîte de réception</p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">Demandes du superviseur</h2>
              </div>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                {verificationData.items.length}
              </span>
            </div>

            <div className="p-4 max-h-[720px] overflow-y-auto space-y-3 bg-[#fffdfa]">
              {verificationData.items.map((item) => (
                <button
                  type="button"
                  key={item.reference}
                  onClick={() => setSelectedReference(item.reference)}
                  className={`w-full rounded-2xl border p-4 text-left transition-all ${
                    selected?.reference === item.reference
                      ? 'border-slate-900 bg-slate-900 text-white shadow-[0_16px_35px_rgba(15,23,42,0.16)]'
                      : 'border-slate-200 bg-white hover:border-amber-200 hover:bg-amber-50/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`flex h-9 w-9 items-center justify-center rounded-2xl ${selected?.reference === item.reference ? 'bg-white/10 text-white' : 'bg-amber-50 text-amber-600'}`}>
                          <ClipboardCheck className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{item.hive_name}</p>
                          <p className={`text-xs truncate ${selected?.reference === item.reference ? 'text-white/70' : 'text-slate-400'}`}>{item.reference}</p>
                        </div>
                      </div>
                      <p className={`mt-3 text-sm leading-relaxed ${selected?.reference === item.reference ? 'text-white/80' : 'text-slate-600'}`}>{item.reason}</p>
                    </div>
                    <span className={`flex-shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold ${selected?.reference === item.reference ? 'border-white/20 bg-white/10 text-white' : statusTone[item.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {item.status}
                    </span>
                  </div>
                </button>
              ))}

              {!verificationData.items.length && (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                    <ClipboardCheck className="h-6 w-6" />
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">Aucune demande active</h3>
                  <p className="mt-2 text-sm text-slate-500 max-w-xs">
                    Lorsqu’un superviseur vous sollicite pour une vérification locale, la demande apparaîtra ici avec les consignes associées.
                  </p>
                </div>
              )}
            </div>
          </aside>

          <section className="rounded-[28px] border border-amber-100 bg-white shadow-sm overflow-hidden">
            {!detail ? (
              <div className="flex min-h-[720px] flex-col items-center justify-center px-6 py-10 text-center bg-[#fffdfa]">
                <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-blue-50 text-blue-600">
                  <Eye className="h-7 w-7" />
                </span>
                <h3 className="mt-4 text-xl font-bold text-slate-900">Sélectionnez une demande</h3>
                <p className="mt-2 max-w-md text-sm text-slate-500">
                  Ouvrez une vérification locale pour consulter les consignes, déclarer vos constats terrain et échanger avec le superviseur dans un contexte partagé.
                </p>
              </div>
            ) : (
              <div className="p-5 sm:p-6 space-y-5 bg-[linear-gradient(180deg,_#ffffff_0%,_#fffdfa_100%)]">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone[detail.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>{detail.status}</span>
                      <span className="rounded-full border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600">{detail.priority}</span>
                    </div>
                    <h2 className="mt-3 text-2xl font-bold text-slate-900">{detail.hive_name}</h2>
                    <p className="mt-2 text-sm text-slate-500 leading-relaxed max-w-3xl">{detail.reason}</p>
                  </div>
                  <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 max-w-sm">
                    <div className="flex items-center gap-2 text-amber-700"><FileText className="h-4 w-4" /><span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Contrat de réponse</span></div>
                    <p className="mt-2 text-sm text-slate-700">Répondez point par point, ajoutez une note globale puis transmettez votre déclaration.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <LabelValue label="Référence" value={detail.reference} />
                  <LabelValue label="Statut" value={detail.status} />
                  <LabelValue label="Conversation" value={detail.conversation_reference || 'Disponible'} />
                </div>

                <div className="rounded-[24px] border border-slate-100 bg-white p-5">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-amber-600" />
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Instructions du superviseur</p>
                  </div>
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">{detail.instructions || 'Aucune instruction complémentaire.'}</p>
                </div>

                {detail.status === 'REQUESTED' && (
                  <div className="rounded-[24px] border border-blue-100 bg-blue-50 p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">Prise en compte de la demande</h3>
                      <p className="mt-1 text-sm text-slate-500">Confirmez que vous avez bien vu la demande avant de réaliser la vérification terrain.</p>
                    </div>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                      disabled={verificationData.pending}
                      onClick={() => run(`ack-${detail.reference}`, () => acknowledgeLocalVerification(detail.reference))}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Prendre en compte la demande
                    </button>
                  </div>
                )}

                {detail.status === 'ACKNOWLEDGED' && (
                  <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="rounded-[24px] border border-slate-100 bg-white p-5">
                      <div className="flex items-center gap-2">
                        <ClipboardCheck className="h-4 w-4 text-emerald-600" />
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Checklist de vérification</p>
                      </div>

                      <div className="mt-4 space-y-3">
                        {detail.items.map((item, index) => (
                          <div key={item.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                            <div className="flex items-start justify-between gap-3 flex-wrap">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-400">Point {index + 1}</p>
                                <h4 className="mt-1 text-sm font-bold text-slate-900">{item.label}</h4>
                                <p className="mt-1 text-sm text-slate-500">{item.instruction || 'Aucune précision complémentaire.'}</p>
                              </div>
                              <select
                                value={outcomes[item.id] || 'CONFORME'}
                                onChange={(event) => setOutcomes((current) => ({ ...current, [item.id]: event.target.value }))}
                                className="min-w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-amber-300"
                              >
                                <option value="CONFORME">Conforme</option>
                                <option value="ANOMALIE_CONSTATEE">Anomalie constatée</option>
                                <option value="NON_VERIFIABLE">Non vérifiable</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4">
                        <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Note générale</label>
                        <textarea
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          placeholder="Ajoutez une remarque terrain, un contexte humain ou des éléments utiles pour la qualification."
                          className="mt-2 min-h-[120px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none resize-y focus:border-amber-300"
                        />
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-slate-800">Résultat global estimé</p>
                            <p className="text-xs text-slate-500">Il sera recalculé automatiquement à partir des réponses choisies.</p>
                          </div>
                        </div>
                        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${resultTone[overallResult]}`}>{overallResult}</span>
                      </div>

                      <div className="mt-5 flex justify-end">
                        <button
                          type="button"
                          className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-5 py-3 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
                          disabled={verificationData.pending}
                          onClick={declare}
                        >
                          <Send className="h-4 w-4" />
                          Transmettre la déclaration
                        </button>
                      </div>
                    </div>

                    <div className="space-y-5">
                      <div className="rounded-[24px] border border-slate-100 bg-white p-5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Résumé de la réponse</p>
                        <div className="mt-4 space-y-2">
                          {detail.items.map((item) => (
                            <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                              <div>
                                <p className="text-sm font-semibold text-slate-800">{item.label}</p>
                                <p className="text-xs text-slate-400">Point de contrôle</p>
                              </div>
                              <span className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${resultTone[outcomes[item.id] || 'CONFORME']}`}>
                                {outcomes[item.id] || 'CONFORME'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-[24px] border border-slate-100 bg-white p-5">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="h-4 w-4 text-blue-600" />
                          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Conseil</p>
                        </div>
                        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                          Utilisez la conversation contextuelle pour demander des précisions, partager une photo ou signaler une difficulté rencontrée sur le terrain.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {detail.declaration && (
                  <div className="rounded-[24px] border border-emerald-100 bg-emerald-50 p-5 flex items-start gap-3">
                    <ShieldCheck className="h-5 w-5 text-emerald-600 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">Preuve humaine enregistrée</p>
                      <p className="mt-1 text-sm text-slate-600">
                        Résultat global : <span className="font-semibold">{detail.declaration.overall_result}</span>. La confirmation opérationnelle dépendra ensuite des observations IoT admissibles et de la décision globale du système.
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-[24px] border border-slate-100 bg-white p-5">
                  <ContextConversation reference={detail.conversation_reference} compact />
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
