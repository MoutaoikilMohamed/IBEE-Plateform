import {
  LayoutDashboard,
  Building2,
  Settings,
  Cog,
  Users,
  BellRing,
  ChevronLeft,
  HeadphonesIcon,
  Hexagon,
  Box,
  MessagesSquare,
  ClipboardCheck,
} from 'lucide-react';

export function getMenuItems(role, scopedApiculteur) {
  const isScoped = !!scopedApiculteur;

  if (role === 'superuser' && !isScoped) {
    return [
      { type: 'section', label: 'Administration globale' },
      { key: 'apiculteurs', label: 'Apiculteurs', path: '/apiculteurs', icon: Building2, end: true },
      { key: 'roles', label: 'Gestion des rôles', path: '/parametres/roles', icon: Users, end: true },
      { type: 'section', label: 'Service' },
      { key: 'support', label: 'Demandes support', path: '/demandes-support', icon: MessagesSquare, end: true },
      { key: 'profile', label: 'Paramètres', path: '/parametres/profile', icon: Settings, end: true },
    ];
  }

  const base = `/apiculteurs/${scopedApiculteur.id}`;
  const items = [];

  if (role === 'superuser' && isScoped) {
    items.push({
      key: 'back',
      label: 'Retour au super compte',
      path: '/apiculteurs',
      icon: ChevronLeft,
      isBack: true,
      end: true,
    });
  }

  items.push(
    { type: 'section', label: 'Pilotage' },
    { key: 'dashboard', label: 'Dashboard', path: `${base}/dashboard`, icon: LayoutDashboard, end: true },
    { key: 'gestion', label: 'Gestion des ruches', path: `${base}/gestion`, icon: Cog, end: true },
    { type: 'section', label: 'Supervision 3D' },
    { key: 'twin-fleet', label: 'Supervision des ruches', path: `${base}/digital-twin`, icon: Hexagon, end: true },
    { key: 'twin-detail', label: 'Ruche opérationnelle', path: `${base}/digital-twin/ruche`, icon: Box, end: false },

    { type: 'section', label: 'Suivi terrain' },
    { key: 'alerts', label: 'Alertes', path: `${base}/statistique-alertes`, icon: BellRing, end: true },
    { key: 'verifications', label: 'Vérifications locales', path: `${base}/verifications-locales`, icon: ClipboardCheck, end: true },

    { type: 'section', label: 'Compte' },
    { key: 'compte', label: 'Paramètres de compte', path: `${base}/parametres/profile`, icon: Settings, end: false },
  );

  if (role === 'admin' || role === 'user') {
    items.push({ key: 'support', label: 'Support', path: `${base}/support`, icon: HeadphonesIcon, end: true });
  }

  return items;
}
