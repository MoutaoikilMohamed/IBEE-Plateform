import React from 'react';
import { Check, X } from 'lucide-react';

const UserSuccessDialog = ({ message = 'Modification enregistrée.', onClose }) => (
  <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/10 p-6 backdrop-blur-sm">
    <div className="relative w-full max-w-sm rounded-[32px] bg-white px-8 py-10 text-center shadow-2xl">
      <button
        type="button"
        onClick={onClose}
        className="absolute right-6 top-6 text-gray-400 transition-colors hover:text-gray-600"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-green-500 text-white">
        <Check className="h-16 w-16" strokeWidth={3} />
      </div>
      <h3 className="mt-7 text-3xl font-bold text-gray-800">SUCCÈS</h3>
      <p className="mt-8 text-lg text-gray-900">{message}</p>
    </div>
  </div>
);

export default UserSuccessDialog;
