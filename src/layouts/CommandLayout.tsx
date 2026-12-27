import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Briefcase,
  CheckSquare,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Megaphone,
  Menu,
  Radio,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { BrandMark } from '../components/BrandMark';
import { NotificationCenter } from '../components/NotificationCenter';
import { MemberMonogram, ToastViewport } from '../components/UIPrimitives';

export const BASE_NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: LayoutDashboard },
  { path: '/workspace', label: 'My Workspace', icon: Briefcase },
  { path: '/team', label: 'Team', icon: Users },
  { path: '/tasks', label: 'Tasks', icon: CheckSquare },
  { path: '/projects', label: 'Projects', icon: FolderKanban },
  { path: '/reports', label: 'Daily Reports', icon: FileText },
  { path: '/ideas', label: 'Ideas & Innovation', icon: Lightbulb },
  { path: '/announcements', label: 'Announcements', icon: Megaphone },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/activity', label: 'Activity History', icon: Activity },
  { path: '/assistant', label: 'AI Assistant', icon: Sparkles },
  { path: '/settings', label: 'Settings', icon: Settings },
] as const;

const CONTROL_CENTRE_ITEM = {
  path: '/control-centre',
  label: 'Control Centre',
  icon: SlidersHorizontal,
} as const;

export function CommandLayout({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, logout } = useAuth();
  const { snapshot, loading, error, isOffline, realtimeStatus, refresh, toasts, dismissToast } =
    useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS.slice(0, -1), CONTROL_CENTRE_ITEM, BASE_NAV_ITEMS[BASE_NAV_ITEMS.length - 1]]
    : [...BASE_NAV_ITEMS];

  const currentNav =
    navItems.find((n) => (n.path === '/' ? location.pathname === '/' : location.pathname.startsWith(n.path))) ||
    navItems[0];

  const orgName = snapshot?.settings.orgName || 'QENTAVO';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#070C18] border-r border-slate-800/70">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/70 shrink-0">
        <BrandMark />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 min-h-[42px] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-500/15 via-blue-500/[0.06] to-transparent text-white border border-blue-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/35 border border-transparent'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-blue-400' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {user && (
        <div className="p-4 border-t border-slate-800/70 space-y-3 shrink-0 bg-[#060A14]">
          <div className="flex items-center gap-3">
            <MemberMonogram name={user.displayName} isActive={user.isActive} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">{user.displayName}</p>
              <p className="text-xs font-mono-tabular text-slate-400 truncate">
                {user.memberId} · @{user.username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="q-btn-secondary w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 q-modal-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/70 bg-[#050811]/85 backdrop-blur-md sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="q-btn-secondary lg:hidden flex items-center justify-center w-10 h-10 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">{orgName}</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-white truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isOffline || realtimeStatus === 'offline' ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 font-medium whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            ) : realtimeStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium whitespace-nowrap">
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Live Sync</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-medium whitespace-nowrap">
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {realtimeStatus === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
                </span>
              </span>
            )}
            <NotificationCenter />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {error && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-xl bg-red-950/40 border border-red-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200"
            >
              <span>{error}</span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void refresh()}
                className="q-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{loading ? 'Retrying...' : 'Retry Sync'}</span>
              </button>
            </div>
          )}
          <div key={location.pathname} className="q-page-enter">
            {children}
          </div>
        </main>
      </div>

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
