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
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[38px] ${
                windowDays === days
                  ? 'bg-slate-200 text-slate-950 border-slate-200'
                  : 'bg-[#0B1120] text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              {days} Days
            </button>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Tasks by Member</h3>
            <p className="text-xs text-slate-400">Completed vs active and pending workload</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={memberSummaries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="displayName" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060911',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="tasksCompleted" name="Completed" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="tasksInProgress" name="In Progress" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="tasksPending" name="Pending" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              {windowDays}-Day Activity Trends
            </h3>
            <p className="text-xs text-slate-400">Daily report submissions and task completions</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activitySeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060911',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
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
                  stroke="#E2E8F0"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Weekly Organisational Report */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h3 className="font-display text-xl font-semibold text-white">
              Automatic Weekly Organisational Report
            </h3>
            <p className="text-xs font-mono-tabular text-slate-400">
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
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white min-h-[38px]"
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
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-700 text-slate-200 rounded-lg hover:border-slate-500 min-h-[38px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export Contributions CSV</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg bg-[#060911] border border-slate-800/80">
            <span className="text-xs text-slate-400">Tasks Completed This Week</span>
            <p className="text-2xl font-display font-semibold text-emerald-400 tabular-nums mt-1">
              {weeklyReport.totalTasksCompletedThisWeek}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#060911] border border-slate-800/80">
            <span className="text-xs text-slate-400">Tasks Still Pending</span>
            <p className="text-2xl font-display font-semibold text-amber-400 tabular-nums mt-1">
              {weeklyReport.totalTasksPending}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#060911] border border-slate-800/80">
            <span className="text-xs text-slate-400">Reports Submitted This Week</span>
            <p className="text-2xl font-display font-semibold text-white tabular-nums mt-1">
              {weeklyReport.totalReportsSubmittedThisWeek}
            </p>
          </div>
        </div>

        {/* Missing Submission Tracking */}
        <div className="p-4 rounded-lg bg-[#060911] border border-slate-800/80 space-y-1">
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
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-4 font-medium">Project</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Milestones</th>
                    <th className="py-2 pl-3 font-medium text-right">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {weeklyReport.projectSummaries.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-medium text-white">{p.name}</td>
                      <td className="py-2.5 px-3 text-slate-300">{p.status}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                        {p.completedMilestones} / {p.totalMilestones}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono-tabular text-white">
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
                  <li key={idx} className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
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
                  <li key={idx} className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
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
                  <li key={idx} className="p-2.5 rounded bg-[#060911] border border-slate-800/80">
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
