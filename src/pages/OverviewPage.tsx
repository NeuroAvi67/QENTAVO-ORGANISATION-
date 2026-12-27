import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Pin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { EmptyState, LoadingSkeleton, MemberMonogram, StatusIndicator } from '../components/UIPrimitives';
import { formatDisplayDate, formatDisplayDateTime, getTodayIsoInTimezone } from '../utils/date';
import { computeDailyActivitySeries, computeMemberContributions } from '../utils/metrics';

export function OverviewPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, error } = useWorkspace();

  const members = snapshot?.members || [];
  const tasks = snapshot?.tasks || [];
  const projects = snapshot?.projects || [];
  const reports = snapshot?.dailyReports || [];
  const announcements = snapshot?.announcements || [];
  const ideas = snapshot?.ideas || [];
  const activityLogs = snapshot?.activityLogs || [];
  const settings = snapshot?.settings;
  const timezone = settings?.timezone || 'Asia/Kolkata';
  const dateFormat = settings?.dateFormat || 'DD/MM/YYYY';

  const activeTasks = useMemo(() => tasks.filter((t) => !t.isArchived), [tasks]);
  const completedCount = activeTasks.filter((t) => t.status === 'completed').length;
  const inProgressCount = activeTasks.filter(
    (t) => t.status === 'in_progress' || t.status === 'under_review'
  ).length;
  const pendingCount = activeTasks.filter(
    (t) => t.status === 'not_started' || t.status === 'blocked'
  ).length;
  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;
  const activeMembersCount = members.filter((m) => m.isActive).length;

  const todayIso = getTodayIsoInTimezone(timezone);
  const weeklySeries = useMemo(
    () => computeDailyActivitySeries(todayIso, 7, activeTasks, reports),
    [todayIso, activeTasks, reports]
  );

  const weeklyCombinedReports = useMemo(
    () => weeklySeries.reduce((sum, day) => sum + day.reportsSubmitted, 0),
    [weeklySeries]
  );
  const weeklyCombinedHours = useMemo(
    () => Number(weeklySeries.reduce((sum, day) => sum + day.totalEffortHours, 0).toFixed(1)),
    [weeklySeries]
  );

  const memberSummaries = useMemo(
    () => computeMemberContributions(members, activeTasks, reports, projects, ideas),
    [members, activeTasks, reports, projects, ideas]
  );

  const memberByUid = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  const sortedAnnouncements = useMemo(() => {
    return [...announcements].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [announcements]);

  if (loading && !snapshot) {
    return <LoadingSkeleton rows={6} />;
  }

  if (error && !snapshot) {
    return <EmptyState title="Unable to Load Overview" description={error} />;
  }

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="q-surface rounded-2xl p-5 sm:p-6 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/45 to-transparent"
        />
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-mono-tabular text-blue-300/90">
              {formatDisplayDate(todayIso, dateFormat)} · {timezone}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Welcome back, {user?.displayName}
            </h2>
            <p className="text-sm text-slate-400 max-w-2xl">
              Live operational summary across QENTAVO workspaces, shared projects, and announcements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/reports"
              className="q-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl min-h-[42px] whitespace-nowrap"
            >
              <span>Submit Daily Report</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section
        aria-label="Organisational Metrics"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4"
      >
        <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
          <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
            Active Members
          </span>
          <p className="text-2xl sm:text-3xl font-display font-semibold text-white tabular-nums">
            {activeMembersCount}{' '}
            <span className="text-sm text-slate-500 font-normal">/ {members.length}</span>
          </p>
        </div>
        <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
          <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
            Active Projects
          </span>
          <p className="text-2xl sm:text-3xl font-display font-semibold text-white tabular-nums">
            {activeProjectsCount}
          </p>
        </div>
        <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
          <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
            Tasks Completed
          </span>
          <p className="text-2xl sm:text-3xl font-display font-semibold text-emerald-400 tabular-nums">
            {completedCount}
          </p>
        </div>
        <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
          <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
            Tasks In Progress
          </span>
          <p className="text-2xl sm:text-3xl font-display font-semibold text-blue-400 tabular-nums">
            {inProgressCount}
          </p>
        </div>
        <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2 col-span-2 sm:col-span-1">
          <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
            Tasks Pending
          </span>
          <p className="text-2xl sm:text-3xl font-display font-semibold text-amber-400 tabular-nums">
            {pendingCount}
          </p>
        </div>
      </section>

      {/* Weekly Progress Chart + Announcements */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 q-surface p-5 sm:p-6 rounded-2xl flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">7-Day Execution Cadence</h3>
              <p className="text-xs text-slate-400">
                Combined daily reports across all {members.length || 5} members and completed tasks (last 7 days)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                  7d Combined Reports
                </span>
                <span className="text-sm font-mono-tabular font-semibold text-blue-300">
                  {weeklyCombinedReports} ({weeklyCombinedHours} hrs)
                </span>
              </div>
              <Link
                to="/analytics"
                className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
              >
                Full Analytics
              </Link>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklySeries} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradCompleted" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradReports" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" />
                <XAxis dataKey="label" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const point = payload[0].payload as (typeof weeklySeries)[number];
                    return (
                      <div className="rounded-xl bg-[#070C18] border border-slate-700/60 px-3.5 py-2.5 text-xs shadow-xl space-y-1">
                        <p className="font-mono-tabular font-semibold text-white">
                          {formatDisplayDate(point.date, dateFormat)}
                        </p>
                        <p className="text-blue-300 font-mono-tabular">
                          Combined Reports: {point.reportsSubmitted} ({point.reportingMembersCount}/{activeMembersCount || members.length} members)
                        </p>
                        {point.totalEffortHours > 0 && (
                          <p className="text-slate-300 font-mono-tabular">
                            Combined Effort: {point.totalEffortHours} hrs
                          </p>
                        )}
                        <p className="text-emerald-400 font-mono-tabular">
                          Tasks Completed: {point.tasksCompleted}
                        </p>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Area
                  type="monotone"
                  dataKey="tasksCompleted"
                  name="Tasks Completed"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="url(#gradCompleted)"
                />
                <Area
                  type="monotone"
                  dataKey="reportsSubmitted"
                  name="Combined Reports (All Members)"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#gradReports)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 q-surface p-5 sm:p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">Recent Announcements</h3>
            <Link
              to="/announcements"
              className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
            >
              View All
            </Link>
          </div>
          {sortedAnnouncements.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              No organisational announcements published yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {sortedAnnouncements.slice(0, 4).map((ann) => (
                <div key={ann.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white truncate">{ann.title}</p>
                    {ann.isPinned && (
                      <span className="inline-flex items-center gap-1 text-xs text-blue-300 shrink-0">
                        <Pin className="w-3 h-3" aria-hidden="true" />
                        <span>Pinned</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2">{ann.description}</p>
                  <p className="text-[11px] font-mono-tabular text-slate-500">
                    {ann.priority} · {formatDisplayDateTime(ann.createdAt, timezone, dateFormat)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Individual Contributions + Activity Feed */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 q-surface p-5 sm:p-6 rounded-2xl space-y-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">Individual Contributions</h3>
            <Link
              to="/team"
              className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
            >
              Team Directory
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Member</th>
                  <th className="py-2.5 px-3 font-medium text-right">Completed</th>
                  <th className="py-2.5 px-3 font-medium text-right">Active</th>
                  <th className="py-2.5 px-3 font-medium text-right">Reports</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Ideas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {memberSummaries.map((m) => (
                  <tr key={m.uid} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <MemberMonogram
                          name={m.displayName}
                          isActive={m.isActive}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-medium text-white">{m.displayName}</p>
                          <p className="text-xs font-mono-tabular text-slate-400">
                            {m.memberId} · {m.isActive ? 'Active' : 'Inactive'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-emerald-400">
                      {m.tasksCompleted}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-blue-300">
                      {m.tasksInProgress + m.tasksPending}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-200">
                      {m.reportsSubmitted}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-tabular text-slate-300">
                      {m.ideasSubmitted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 q-surface p-5 sm:p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">Organisational Activity</h3>
            <Link
              to="/activity"
              className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
            >
              Audit Log
            </Link>
          </div>
          {activityLogs.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Activity events appear automatically as actions occur.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {activityLogs.slice(0, 6).map((log) => {
                const actor = memberByUid.get(log.actorUid);
                return (
                  <div key={log.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-200 font-medium truncate">
                        {actor?.displayName || log.actorUid} · {log.eventType.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-slate-500">
                        {formatDisplayDateTime(log.timestamp, timezone, dateFormat)}
                      </p>
                    </div>
                    <StatusIndicator tone="neutral" label={log.resourceType} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
