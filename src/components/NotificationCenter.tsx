import { useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { formatDisplayDateTime } from '../utils/date';

export function NotificationCenter() {
  const { user } = useAuth();
  const { snapshot, refresh, pushToast } = useWorkspace();
  const [open, setOpen] = useState(false);

  const notifications = snapshot?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.read).length;
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  async function handleMarkRead(id: string) {
    try {
      await qentavoApi.markNotificationRead(id);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to mark notification.');
    }
  }

  async function handleMarkAllRead() {
    if (!user?.uid) return;
    try {
      await qentavoApi.markAllNotificationsRead(user.uid);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update notifications.');
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative flex items-center justify-center w-10 h-10 rounded-lg border border-slate-800 bg-[#0B1120] text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded bg-slate-200 text-slate-950 text-[11px] font-mono-tabular font-semibold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            className="absolute right-0 mt-2 w-80 sm:w-96 z-40 bg-[#0B1120] border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden"
            role="region"
            aria-label="Notification Centre"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-sm font-semibold text-white">Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="text-xs text-slate-300 hover:text-white font-medium"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No notifications yet.
                </div>
              ) : (
                notifications.slice(0, 20).map((ntf) => (
                  <div
                    key={ntf.id}
                    className={`p-3.5 flex items-start justify-between gap-3 ${
                      ntf.read ? 'bg-transparent' : 'bg-slate-800/30'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <p className={`text-xs leading-relaxed ${ntf.read ? 'text-slate-400' : 'text-slate-100 font-medium'}`}>
                        {ntf.message}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-slate-500">
                        {formatDisplayDateTime(ntf.createdAt, timezone, dateFormat)}
                      </p>
                    </div>
                    {!ntf.read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(ntf.id)}
                        aria-label="Mark notification as read"
                        className="p-1.5 rounded border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
