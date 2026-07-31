import React from 'react';
import { X, Lock, Thermometer, Droplets, Battery, Volume2, MapPin } from 'lucide-react';

const TYPE_CONFIG = {
  security: {
    bg: 'bg-orange-50',
    titleColor: 'text-orange-600',
    label: 'Alerte de sécurité',
    Icon: Lock,
    iconColor: 'text-blue-600',
    border: 'border-orange-100',
    accent: 'bg-orange-400',
  },
  temperature: {
    bg: 'bg-red-50',
    titleColor: 'text-red-600',
    label: 'Température élevée',
    Icon: Thermometer,
    iconColor: 'text-red-500',
    border: 'border-red-100',
    accent: 'bg-red-400',
  },
  humidity: {
    bg: 'bg-blue-50',
    titleColor: 'text-blue-600',
    label: 'Humidité élevée',
    Icon: Droplets,
    iconColor: 'text-blue-500',
    border: 'border-blue-100',
    accent: 'bg-blue-400',
  },
  battery: {
    bg: 'bg-amber-50',
    titleColor: 'text-amber-600',
    label: 'Batterie faible',
    Icon: Battery,
    iconColor: 'text-amber-500',
    border: 'border-amber-100',
    accent: 'bg-amber-400',
  },
  sound: {
    bg: 'bg-green-50',
    titleColor: 'text-green-600',
    label: 'Activité sonore',
    Icon: Volume2,
    iconColor: 'text-green-500',
    border: 'border-green-100',
    accent: 'bg-green-400',
  },
  geofencing: {
    bg: 'bg-red-50',
    titleColor: 'text-red-600',
    label: 'Hors zone',
    Icon: MapPin,
    iconColor: 'text-red-500',
    border: 'border-red-100',
    accent: 'bg-red-400',
  },
};

const FALLBACK = TYPE_CONFIG.security;

const NotificationItem = ({ notification, onDismiss }) => {
  const config = TYPE_CONFIG[notification.type] ?? FALLBACK;
  const { Icon } = config;

  return (
    <div className={`relative overflow-hidden rounded-2xl border ${config.border} ${config.bg} px-4 py-3.5 transition-all hover:-translate-y-0.5 hover:shadow-sm`}>
      <span className={`absolute inset-y-0 left-0 w-1 ${config.accent}`} />

      {onDismiss && (
        <button
          onClick={() => onDismiss(notification.id)}
          className="absolute top-3 right-3 text-slate-300 hover:text-slate-500 transition-colors"
          aria-label="Ignorer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      <div className="flex items-start gap-3 pr-5">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-white/80 shadow-sm">
          <Icon className={`w-4 h-4 ${config.iconColor}`} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className={`text-xs font-semibold ${config.titleColor}`}>{notification.title || config.label}</p>
            <p className="text-[10px] text-slate-400 flex-shrink-0">{notification.time}</p>
          </div>

          <p className="mt-1 text-sm font-medium text-slate-700 leading-snug">{config.label}</p>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">{notification.message}</p>
        </div>
      </div>
    </div>
  );
};

export default NotificationItem;
