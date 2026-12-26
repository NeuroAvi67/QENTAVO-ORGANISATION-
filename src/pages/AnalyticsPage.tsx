import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { LoadingSkeleton } from '../components/UIPrimitives';
import { formatDisplayDate, getTodayIsoInTimezone } from '../utils/date';
import {
  buildContributionsCsv,
  downloadTextFile,
  exportWeeklyReportPdf,
} from '../utils/export';
import {
  computeDailyActivitySeries,
  computeMemberContributions,
  generateWeeklyOrganisationReport,
} from '../utils/metrics';

export function AnalyticsPage() {
  const { isAdmin } = useAuth();
  const { snapshot, loading } = useWorkspace();
  const [windowDays, setWindowDays] = useState<7 | 14 | 30>(7);

  const members = snapshot?.members || [];
  const tasks = snapshot?.tasks || [];
  const reports = snapshot?.dailyReports || [];
  const projects = snapshot?.projects || [];
  const ideas = snapshot?.ideas || [];
  const settings = snapshot?.settings;
  const timezone = settings?.timezone || 'Asia/Kolkata';
  const dateFormat = settings?.dateFormat || 'DD/MM/YYYY';
  const todayIso = getTodayIsoInTimezone(timezone);

  const activeTasks = useMemo(() => tasks.filter((t) => !t.isArchived), [tasks]);

  const memberSummaries = useMemo(
    () => computeMemberContributions(members, activeTasks, reports, projects, ideas),
    [members, activeTasks, reports, projects, ideas]
  );

  const activitySeries = useMemo(
    () => computeDailyActivitySeries(todayIso, windowDays, activeTasks, reports),
    [todayIso, windowDays, activeTasks, reports]
  );

  const weeklyReport = useMemo(
    () => generateWeeklyOrganisationReport(todayIso, members, activeTasks, reports, projects, ideas),
    [todayIso, members, activeTasks, reports, projects, ideas]
  );

  if (loading && !snapshot) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">
            Organisational Analytics &amp; Weekly Report
          </h2>
          <p className="text-sm text-slate-400">
            Transparent metrics derived strictly from submitted tasks, reports, projects, and ideas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setWindowDays(days)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-xl border min-h-[38px] transition-colors ${
                windowDays === days
                  ? 'bg-blue-500/15 text-blue-300 border-blue-400/40'
                  : 'q-btn-secondary'
              }`}
            >
              {days} Days
            </button>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="q-surface p-5 sm:p-6 rounded-2xl space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Tasks by Member</h3>
            <p className="text-xs text-slate-400">Completed vs active and pending workload</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={memberSummaries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" />
                <XAxis dataKey="displayName" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#070C18',
                    borderColor: 'rgba(148, 163, 184, 0.24)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                    boxShadow: '0 14px 30px -10px rgba(0,0,0,0.8)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="tasksCompleted" name="Completed" fill="#10B981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="tasksInProgress" name="In Progress" fill="#3B82F6" radius={[5, 5, 0, 0]} />
                <Bar dataKey="tasksPending" name="Pending" fill="#F59E0B" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="q-surface p-5 sm:p-6 rounded-2xl space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              {windowDays}-Day Activity Trends
            </h3>
            <p className="text-xs text-slate-400">Daily report submissions and task completions</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activitySeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#070C18',
                    borderColor: 'rgba(148, 163, 184, 0.24)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                    boxShadow: '0 14px 30px -10px rgba(0,0,0,0.8)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="tasksCompleted"
                  name="Tasks Completed"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="reportsSubmitted"
                  name="Daily Reports"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Weekly Organisational Report */}
      <section className="q-surface p-5 sm:p-6 rounded-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h3 className="font-display text-xl font-semibold text-white">
              Automatic Weekly Organisational Report
            </h3>
            <p className="text-xs font-mono-tabular text-blue-300/90">
              Window: {formatDisplayDate(weeklyReport.weekStart, dateFormat)} to{' '}
              {formatDisplayDate(weeklyReport.weekEnd, dateFormat)}
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportWeeklyReportPdf(
                    weeklyReport,
                    settings?.orgName || 'QENTAVO',
                    dateFormat
                  )
                }
                className="q-btn-primary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl min-h-[38px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export Weekly PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `qentavo-contributions-${weeklyReport.weekEnd}.csv`,
                    buildContributionsCsv(weeklyReport.memberSummaries),
                    'text/csv;charset=utf-8'
                  )
                }
                className="q-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl min-h-[38px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export Contributions CSV</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="q-subsurface p-4 rounded-xl">
            <span className="text-[11px] uppercase tracking-[0.06em] text-slate-400">
              Tasks Completed This Week
            </span>
            <p className="text-2xl font-display font-semibold text-emerald-400 tabular-nums mt-1">
              {weeklyReport.totalTasksCompletedThisWeek}
            </p>
          </div>
          <div className="q-subsurface p-4 rounded-xl">
            <span className="text-[11px] uppercase tracking-[0.06em] text-slate-400">
              Tasks Still Pending
            </span>
            <p className="text-2xl font-display font-semibold text-amber-400 tabular-nums mt-1">
              {weeklyReport.totalTasksPending}
            </p>
          </div>
          <div className="q-subsurface p-4 rounded-xl">
            <span className="text-[11px] uppercase tracking-[0.06em] text-slate-400">
              Reports Submitted This Week
            </span>
            <p className="text-2xl font-display font-semibold text-blue-400 tabular-nums mt-1">
              {weeklyReport.totalReportsSubmittedThisWeek}
            </p>
          </div>
        </div>

        {/* Missing Submission Tracking */}
        <div className="q-subsurface p-4 rounded-xl space-y-1">
          <h4 className="text-xs font-semibold text-slate-300">Report Submission Compliance</h4>
          {weeklyReport.missingReportMembers.length > 0 ? (
            <p className="text-xs text-amber-400 leading-relaxed">
              Missing weekly submissions from:{' '}
              {weeklyReport.missingReportMembers
                .map((m) => `${m.displayName} (${m.memberId})`)
                .join(' · ')}
            </p>
          ) : (
            <p className="text-xs text-emerald-400">
              All active members submitted at least one daily report during this 7-day window.
            </p>
          )}
        </div>

        {/* Project Progress Table */}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-white">Project Progress</h4>
          {weeklyReport.projectSummaries.length === 0 ? (
            <p className="text-xs text-slate-400">No active projects recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-4 font-medium">Project</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Milestones</th>
                    <th className="py-2 pl-3 font-medium text-right">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {weeklyReport.projectSummaries.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/20 transition-colors">
                      <td className="py-2.5 pr-4 font-medium text-white">{p.name}</td>
                      <td className="py-2.5 px-3 text-slate-300">{p.status}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                        {p.completedMilestones} / {p.totalMilestones}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono-tabular text-blue-300">
                        {p.progressPercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Challenges, Achievements & Priorities */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-white">Major Challenges</h4>
            {weeklyReport.majorChallenges.length === 0 ? (
              <p className="text-xs text-slate-500">None reported this week.</p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-300">
                {weeklyReport.majorChallenges.map((c, idx) => (
                  <li key={idx} className="q-subsurface p-3 rounded-xl">
                    <span className="font-medium text-white">{c.memberName}: </span>
                    {c.challenge}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-white">Achievements</h4>
            {weeklyReport.achievements.length === 0 ? (
              <p className="text-xs text-slate-500">No completed tasks or milestones this week.</p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-300">
                {weeklyReport.achievements.map((a, idx) => (
                  <li key={idx} className="q-subsurface p-3 rounded-xl">
                    {a}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-white">Next Week Priorities</h4>
            {weeklyReport.nextWeekPriorities.length === 0 ? (
              <p className="text-xs text-slate-500">No forward objectives submitted yet.</p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-300">
                {weeklyReport.nextWeekPriorities.map((n, idx) => (
                  <li key={idx} className="q-subsurface p-3 rounded-xl">
                    <span className="font-medium text-white">{n.memberName}: </span>
                    {n.objective}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
