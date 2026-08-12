import React from 'react';
import { X } from 'lucide-react';

const UserConfirmDialog = ({
  title,
  body,
  cancelLabel = "Continuer l'édition",
  confirmLabel,
  confirmTone = 'green',
  onCancel,
  onConfirm,
  isSubmitting,
}) => (
  <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/10 p-6 backdrop-blur-sm">
    <div className="relative w-full max-w-sm rounded-[26px] bg-white px-8 py-8 text-center shadow-2xl">
      <button
        type="button"
        onClick={onCancel}
        className="absolute right-5 top-5 text-gray-400 transition-colors hover:text-gray-600"
      >
        <X className="h-5 w-5" />
      </button>

      <h3 className="mt-5 text-xl font-bold text-gray-950">{title}</h3>
      <p className="mx-auto mt-7 max-w-xs text-sm leading-relaxed text-gray-600">{body}</p>

      <div className="mt-8 grid grid-cols-2 gap-6">
        <button
          type="button"
          onClick={onCancel}
          className="h-11 rounded-xl bg-slate-400/70 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-400"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSubmitting}
          className={`h-11 rounded-xl px-4 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
            confirmTone === 'red' ? 'bg-red-500 hover:bg-red-600' : 'bg-green-600 hover:bg-green-700'
          }`}
        >
          {isSubmitting ? '...' : confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

export default UserConfirmDialog;
