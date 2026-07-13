import { CheckCircle2 } from 'lucide-react';

const messages = {
  deleted: 'La discussion a été supprimée avec succès.',
  closed: 'La discussion a été clôturée avec succès.',
};

const SupportActionToast = ({ type }) => {
  if (!type) return null;

  return (
    <div className="absolute right-6 top-6 z-30 flex min-h-14 items-center gap-3 rounded-lg bg-green-600 px-5 py-3 text-white shadow-lg">
      <CheckCircle2 className="h-5 w-5 shrink-0" />
      <p className="text-xs font-semibold">{messages[type] ?? 'Action effectuée avec succès.'}</p>
    </div>
  );
};

export default SupportActionToast;
