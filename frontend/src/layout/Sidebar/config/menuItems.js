// layout/Sidebar/config/menuItems.js  — add Map item

import {
  LayoutDashboard, Building2, Settings, Cog,
  Users, BellRing, Wrench, ChevronLeft,
  HeadphonesIcon, Map, Hexagon, MessagesSquare, ClipboardCheck,
} from 'lucide-react';

export function getMenuItems(role, scopedApiculteur) {
  const isScoped = !!scopedApiculteur;

  if (role === 'superuser' && !isScoped) {
    return [
      { key: 'apiculteurs', label: 'Apiculteurs',       path: '/apiculteurs',      icon: Building2,       end: true },
      { key: 'roles',       label: 'Gestion des rôles', path: '/parametres/roles', icon: Users,           end: true },
      { key: 'support',     label: 'Demande support',    path: '/demandes-support', icon: MessagesSquare,  end: true },
      { key: 'profile',     label: 'Paramètres',         path: '/parametres/profile',  icon: Settings,        end: true },
    ];
  }

  const base  = `/apiculteurs/${scopedApiculteur.id}`;
  const items = [];

  if (role === 'superuser' && isScoped) {
    items.push({
      key: 'back', label: 'Retour au super compte',
      path: '/apiculteurs', icon: ChevronLeft, isBack: true, end: true,
    });
  }

  items.push(
    { key: 'dashboard',  label: 'Dashboard',          path: `${base}/dashboard`,           icon: LayoutDashboard, end: true  },
    { key: 'gestion',    label: 'Gestion des ruches', path: `${base}/gestion`,             icon: Cog,             end: true  },
    { key: 'map',        label: 'Carte des ruches',   path: `${base}/gestion/map`,         icon: Map,             end: true  }, // ← NEW
    { key: 'twin',       label: 'Digital Twin',        path: `${base}/digital-twin`,        icon: Hexagon,         end: false },
    { key: 'thresholds', label: 'Parametres',         path: `${base}/thresholds`,          icon: Wrench,          end: false },
    { key: 'alerts',     label: 'Alertes',            path: `${base}/statistique-alertes`, icon: BellRing,        end: true  },
    { key: 'verifications', label: 'Vérifications locales', path: `${base}/verifications-locales`, icon: ClipboardCheck, end: true },
  );

  if (role === 'admin') {
    items.push(
      { key: 'compte',  label: 'Gestion des compte', path: `${base}/parametres/compte`, icon: Settings,       end: false },
      { key: 'support', label: 'Support',             path: `${base}/support`,           icon: HeadphonesIcon, end: true  },
    );
  }

  if (role === 'user') {
    items.push(
      { key: 'support', label: 'Support', path: `${base}/support`, icon: HeadphonesIcon, end: true },
    );
  }

  return items;
}
