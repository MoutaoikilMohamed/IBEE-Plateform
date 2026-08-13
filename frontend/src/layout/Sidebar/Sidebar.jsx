import React from 'react';
import { NavLink } from 'react-router-dom';
import { LogOut, ChevronRight, Radio, Sparkles, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { getMenuItems } from './config/menuItems';
import useScopeStore from '../../store/useScopeStore';
import { useMe } from '../../hooks/useMe';

const roleColors = {
  superuser: { bg: 'bg-purple-100', text: 'text-purple-700', label: 'Super Admin' },
  admin: { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Admin' },
  supervisor: { bg: 'bg-indigo-100', text: 'text-indigo-700', label: 'Superviseur' },
  user: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Utilisateur' },
};

const Sidebar = ({ role, scopedApiculteur, onNavigate, onLogoutRequest, collapsed = false, onCollapse }) => {
  const clearScope = useScopeStore((s) => s.clearScope);
  const { data: me } = useMe();

  const menuItems = getMenuItems(role, scopedApiculteur);

  const profilePath = scopedApiculteur
    ? `/apiculteurs/${scopedApiculteur.id}/parametres/profile`
    : '/parametres/profile';

  const initials = me?.full_name
    ? me.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
    : me?.email?.[0]?.toUpperCase() ?? '?';

  const displayName = me?.full_name ?? me?.email ?? '—';
  const roleStyle = roleColors[role] ?? roleColors.user;

  return (
    <aside className={`w-[250px] h-full bg-[#fffdfa] border-r border-amber-100/80 flex flex-col lg:m-2 lg:mr-0 lg:rounded-[28px] lg:border lg:shadow-[0_20px_50px_rgba(15,23,42,0.06)] lg:transition-[width] overflow-hidden ${collapsed ? 'lg:w-20' : 'lg:w-[250px]'}`}>
      <div className="px-5 py-5 border-b border-amber-100/80 bg-gradient-to-b from-amber-50/70 to-white">
        <div className="flex items-center gap-3">
          <div className={`flex flex-1 items-center gap-3 ${collapsed ? 'lg:hidden' : ''}`}>
            <div className="w-10 h-10 bg-amber-500 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm shadow-amber-500/20">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M17.5 13.3329V6.66626C17.4994 6.07143 17.1818 5.52201 16.6667 5.22459L10.8333 1.89126C10.3177 1.59354 9.68233 1.59354 9.16667 1.89126L3.33333 5.22459C2.81819 5.52201 2.50061 6.07143 2.5 6.66626V13.3329C2.50061 13.9278 2.81819 14.4772 3.33333 14.7746L9.16667 18.1079C9.68233 18.4056 10.3177 18.4056 10.8333 18.1079L16.6667 14.7746C17.1818 14.4772 17.4994 13.9278 17.5 13.3329"
                  stroke="white"
                  strokeWidth="1.66667"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <span className="font-bold text-slate-900 text-lg leading-none">IBEE</span>
              <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-amber-600 font-semibold">
                espace apiculteur
              </p>
            </div>
          </div>

          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className={`hidden lg:inline-flex rounded-xl p-2 text-slate-500 transition-colors hover:bg-amber-50 hover:text-amber-700 ${collapsed ? 'mx-auto' : ''}`}
              aria-label={collapsed ? 'Agrandir le menu' : 'Réduire le menu'}
              title={collapsed ? 'Agrandir le menu' : 'Réduire le menu'}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          )}
        </div>

        {scopedApiculteur?.company_name && (
          <div className={`mt-4 rounded-2xl border border-amber-200/80 bg-white px-3.5 py-3 shadow-sm ${collapsed ? 'lg:hidden' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] text-amber-600 font-semibold uppercase tracking-[0.16em]">Coopérative</p>
                <p className="text-sm font-semibold text-slate-800 truncate mt-1">{scopedApiculteur.company_name}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-600 border border-emerald-100">
                <Radio className="h-3 w-3" />
                En direct
              </span>
            </div>
          </div>
        )}
      </div>

      <nav className={`flex-1 px-3 py-4 overflow-y-auto ${collapsed ? 'lg:px-2' : ''}`}>
        <div className="space-y-4">
          {menuItems.map((item) => {
            if (item.type === 'section') {
              return (
                <p
                  key={`section-${item.label}`}
                  className={`px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 ${collapsed ? 'lg:hidden' : ''}`}
                >
                  {item.label}
                </p>
              );
            }

            const Icon = item.icon;

            if (item.isBack) {
              return (
                <NavLink
                  key={item.key}
                  to={item.path}
                  end
                  onClick={() => {
                    clearScope();
                    onNavigate?.();
                  }}
                  className={`flex items-center gap-3 px-3 py-3 rounded-2xl text-sm font-medium text-amber-700 hover:bg-amber-50 transition-colors border border-amber-200 bg-amber-50/70 ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
                  aria-label={item.label}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={16} />
                  <span className={collapsed ? 'lg:hidden' : ''}>{item.label}</span>
                </NavLink>
              );
            }

            return (
              <NavLink
                key={item.key}
                to={item.path}
                end={item.end ?? true}
                onClick={() => onNavigate?.()}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `group flex items-center gap-3 px-3 py-3 rounded-2xl text-sm font-medium transition-all duration-200 ${collapsed ? 'lg:justify-center lg:px-2' : ''} ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-[0_10px_30px_rgba(15,23,42,0.16)]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                        isActive
                          ? 'bg-white/12 text-white'
                          : 'bg-slate-100 text-slate-500 group-hover:bg-amber-50 group-hover:text-amber-600'
                      }`}
                    >
                      <Icon size={16} />
                    </span>
                    <span className={`flex-1 truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                    <ChevronRight
                      size={14}
                      className={`flex-shrink-0 transition-all ${collapsed ? 'lg:hidden' : ''} ${
                        isActive ? 'text-white/60' : 'text-slate-300 group-hover:text-slate-400 group-hover:translate-x-0.5'
                      }`}
                    />
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-amber-100/80 bg-white">
        <NavLink
          to={profilePath}
          end
          onClick={() => onNavigate?.()}
          aria-label="Profil"
          title={collapsed ? 'Profil' : undefined}
          className={({ isActive }) =>
            `group mx-3 mt-3 flex items-center gap-3 rounded-2xl border px-3.5 py-3.5 transition-all ${collapsed ? 'lg:justify-center lg:px-2' : ''} ${
              isActive
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <div className="w-10 h-10 rounded-2xl bg-amber-500 flex items-center justify-center flex-shrink-0 shadow-sm shadow-amber-500/20">
                <span className="text-xs font-bold text-white">{initials}</span>
              </div>
              <div className={`flex-1 min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
                <p className="text-sm font-semibold text-slate-800 truncate leading-tight">{displayName}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`inline-flex text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${roleStyle.bg} ${roleStyle.text}`}>
                    {roleStyle.label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <Sparkles className="h-3 w-3" />
                    profil
                  </span>
                </div>
              </div>
              <ChevronRight
                size={14}
                className={`flex-shrink-0 transition-all duration-200 ${collapsed ? 'lg:hidden' : ''} ${
                  isActive ? 'text-slate-600' : 'text-slate-300 group-hover:text-slate-400 group-hover:translate-x-0.5'
                }`}
              />
            </>
          )}
        </NavLink>

        <div className="px-3 pb-4 pt-2">
          <button
            onClick={onLogoutRequest}
            className={`w-full flex items-center gap-2.5 px-3 py-3 rounded-2xl text-sm font-medium text-rose-500 hover:bg-rose-50 hover:text-rose-600 transition-colors ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
            aria-label="Déconnexion"
            title={collapsed ? 'Déconnexion' : undefined}
          >
            <LogOut size={15} />
            <span className={collapsed ? 'lg:hidden' : ''}>Déconnexion</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
