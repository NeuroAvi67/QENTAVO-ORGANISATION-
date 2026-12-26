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
  const { snapshot, isOffline, realtimeStatus, toasts, dismissToast } = useWorkspace();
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
    <div className="flex flex-col h-full bg-[#090E1B] border-r border-slate-800/80">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <BrandMark />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-slate-400 hover:text-white"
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
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[42px] whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-200/10 text-white border border-slate-700/80'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40 border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {user && (
        <div className="p-4 border-t border-slate-800/80 space-y-3 shrink-0">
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
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-[#060911] border border-slate-800 rounded-lg hover:text-white hover:border-slate-600 transition-colors min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060911] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#060911]/95 backdrop-blur-xs sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden flex items-center justify-center w-10 h-10 rounded-lg border border-slate-800 bg-[#0B1120] text-slate-200 hover:border-slate-600"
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
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 font-medium">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            ) : realtimeStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Live Sync</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-medium">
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
          {children}
        </main>
      </div>

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
