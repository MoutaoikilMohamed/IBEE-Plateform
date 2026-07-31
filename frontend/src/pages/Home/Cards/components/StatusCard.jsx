import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { LockOpen, X, ChevronDown } from 'lucide-react';

const toneClasses = {
  amber: {
    shell: 'border-amber-200 bg-gradient-to-br from-white to-amber-50/60',
    accent: 'bg-amber-500',
    chip: 'bg-amber-50 text-amber-700 border-amber-100',
    title: 'text-slate-900',
  },
  red: {
    shell: 'border-red-200 bg-gradient-to-br from-white to-red-50/60',
    accent: 'bg-red-500',
    chip: 'bg-red-50 text-red-700 border-red-100',
    title: 'text-red-600',
  },
  blue: {
    shell: 'border-blue-200 bg-gradient-to-br from-white to-blue-50/60',
    accent: 'bg-blue-500',
    chip: 'bg-blue-50 text-blue-700 border-blue-100',
    title: 'text-slate-900',
  },
  emerald: {
    shell: 'border-emerald-200 bg-gradient-to-br from-white to-emerald-50/60',
    accent: 'bg-emerald-500',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    title: 'text-slate-900',
  },
};

const OpenHivesPopover = ({ hives, cardRef, anchorRef, onClose }) => {
  const popoverRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

  const reposition = useCallback(() => {
    const rect = cardRef?.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 10, left: rect.left, width: rect.width });
  }, [cardRef]);

  useEffect(() => {
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [reposition]);

  useEffect(() => {
    const handler = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target) && anchorRef.current && !anchorRef.current.contains(e.target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose, anchorRef]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return createPortal(
    <div
      ref={popoverRef}
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 9999 }}
      className="bg-white rounded-2xl border border-red-100 shadow-[0_20px_50px_rgba(15,23,42,0.12)] overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-red-100 bg-red-50">
        <div className="flex items-center gap-2">
          <LockOpen className="w-4 h-4 text-red-500 flex-shrink-0" />
          <span className="text-xs font-semibold text-red-700">
            {hives.length} ruche{hives.length > 1 ? 's' : ''} ouverte{hives.length > 1 ? 's' : ''}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-100 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="overflow-y-auto divide-y divide-gray-50" style={{ maxHeight: '220px' }}>
        {hives.map((hive, i) => (
          <div key={hive.id ?? i} className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
                <LockOpen className="w-4 h-4 text-red-500" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800 truncate">{hive.name?.toUpperCase() ?? `Ruche ${hive.id}`}</p>
                {hive.location_name && <p className="text-[11px] text-slate-400 truncate">{hive.location_name}</p>}
              </div>
            </div>
            <span className="ml-2 flex-shrink-0 px-2 py-1 rounded-full bg-red-100 text-red-600 text-[10px] font-bold uppercase">
              Ouverte
            </span>
          </div>
        ))}
      </div>

      <div className="px-4 py-2.5 bg-slate-50 border-t border-gray-100">
        <p className="text-[11px] text-slate-500 text-center">Conseil : programmez une vérification locale si la situation persiste.</p>
      </div>
    </div>,
    document.body,
  );
};

const StatusCard = ({ card }) => {
  const {
    label,
    state,
    stateColor,
    title,
    subTitle,
    icon,
    isLoading,
    urgent,
    openHives,
    hint,
    tone = urgent ? 'red' : 'amber',
  } = card;

  const [popoverOpen, setPopoverOpen] = useState(false);
  const btnRef = useRef(null);
  const cardRef = useRef(null);
  const hasOpen = openHives && openHives.length > 0;
  const styles = toneClasses[tone] ?? toneClasses.amber;

  return (
    <div
      ref={cardRef}
      className={`relative overflow-hidden rounded-[24px] border p-5 min-h-[190px] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_35px_rgba(15,23,42,0.08)] ${styles.shell}`}
    >
      <span className={`absolute inset-x-0 top-0 h-1 ${styles.accent}`} />

      <div className="flex items-start justify-between gap-4">
        <div>
          {label && <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{label}</p>}
          {state && (
            <div className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${styles.chip} ${stateColor ?? ''}`}>
              {state}
            </div>
          )}
        </div>
        <div className="flex-shrink-0">{icon}</div>
      </div>

      <div className="mt-7 flex flex-col items-baseline w-full">
        {isLoading ? (
          <div className="h-8 w-24 bg-slate-100 rounded-xl animate-pulse mt-2" />
        ) : (
          <h3 className={`text-[30px] leading-none font-bold ${styles.title}`}>{title ?? '—'}</h3>
        )}
        {isLoading ? (
          <div className="h-3 w-40 bg-slate-100 rounded animate-pulse mt-3" />
        ) : (
          <p className="mt-3 text-sm text-slate-500 leading-relaxed">{subTitle}</p>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-400">{hint}</p>

        {hasOpen && (
          <button
            ref={btnRef}
            onClick={() => setPopoverOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 ${
              popoverOpen
                ? 'bg-red-100 text-red-700 border-red-200'
                : 'bg-white/80 text-slate-500 border-slate-200 hover:border-red-200 hover:text-red-600'
            }`}
          >
            Voir les ruches ouvertes
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${popoverOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      {hasOpen && popoverOpen && (
        <OpenHivesPopover
          hives={openHives}
          cardRef={cardRef}
          anchorRef={btnRef}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </div>
  );
};

export default StatusCard;
