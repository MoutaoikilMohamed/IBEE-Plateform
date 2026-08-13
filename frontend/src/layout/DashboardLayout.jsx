import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate, useParams } from 'react-router-dom';
import Sidebar from './Sidebar/Sidebar';
import useAuthStore from '../store/useAuthStore';
import useScopeStore from '../store/useScopeStore';
import { useApiculteurList } from '../hooks/useApiculteurs';
import { Menu } from 'lucide-react';
import LogoutConfirmModal from './Sidebar/components/LogoutConfirmModal';

const DashboardLayout = () => {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { scopedApiculteur, setScopedApiculteur, clearScope } = useScopeStore();
  const { apiculteurId } = useParams();
  const navigate = useNavigate();
  const { data: apiculteurs } = useApiculteurList();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    if (user?.role !== 'superuser') return;
    if (apiculteurId) {
      const found = apiculteurs?.find((a) => a.id === Number(apiculteurId));
      setScopedApiculteur({
        id: Number(apiculteurId),
        company_name: found?.company_name ?? '...',
      });
    } else {
      clearScope();
    }
  }, [apiculteurId, apiculteurs, user?.role, setScopedApiculteur, clearScope]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [apiculteurId]);

  const resolvedScope =
    user?.role !== 'superuser' && user?.apiculteur_id
      ? { id: user.apiculteur_id, company_name: '' }
      : scopedApiculteur;

  const confirmLogout = () => {
    clearScope();
    logout();
    navigate('/login');
  };

  const handleLogoutRequest = () => {
    if (user?.role === 'superuser') {
      setShowLogoutConfirm(true);
      return;
    }
    confirmLogout();
  };

  return (
    <div className="flex h-screen bg-[#fcf8f1] overflow-hidden">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <div
        className={`
          fixed inset-y-0 left-0 z-30 h-full
          transform transition-transform duration-300 ease-in-out
          lg:static lg:translate-x-0 lg:z-auto lg:overflow-hidden lg:transition-[width]
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          ${sidebarCollapsed ? 'lg:w-[88px]' : 'lg:w-[266px]'}
        `}
      >
        <Sidebar
          role={user?.role}
          scopedApiculteur={resolvedScope}
          onNavigate={() => setSidebarOpen(false)}
          onLogoutRequest={handleLogoutRequest}
          collapsed={sidebarCollapsed}
          onCollapse={() => setSidebarCollapsed((collapsed) => !collapsed)}
        />
      </div>

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <header className="flex items-center gap-3 px-4 py-3 bg-white/90 backdrop-blur border-b border-amber-100 lg:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-xl text-slate-600 hover:bg-amber-50 transition-colors"
            aria-label="Ouvrir le menu"
          >
            <Menu size={20} />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-amber-500 rounded-xl flex items-center justify-center shadow-sm shadow-amber-500/20">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
                <path
                  d="M17.5 13.3329V6.66626C17.4994 6.07143 17.1818 5.52201 16.6667 5.22459L10.8333 1.89126C10.3177 1.59354 9.68233 1.59354 9.16667 1.89126L3.33333 5.22459C2.81819 5.52201 2.50061 6.07143 2.5 6.66626V13.3329C2.50061 13.9278 2.81819 14.4772 3.33333 14.7746L9.16667 18.1079C9.68233 18.4056 10.3177 18.4056 10.8333 18.1079L16.6667 14.7746C17.1818 14.4772 17.4994 13.9278 17.5 13.3329"
                  stroke="white"
                  strokeWidth="1.66667"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <span className="font-bold text-slate-900 leading-none">IBEE</span>
              <p className="text-[10px] uppercase tracking-[0.16em] text-amber-600 font-semibold">navigation</p>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-2 sm:p-3 lg:p-4">
          <div className="min-h-full rounded-[28px] border border-amber-100/80 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.05)] overflow-hidden">
            <Outlet />
          </div>
        </main>
      </div>

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={confirmLogout}
        roleLabel="Super Admin"
      />
    </div>
  );
};

export default DashboardLayout;
