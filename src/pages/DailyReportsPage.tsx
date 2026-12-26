import React, { useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { EmptyState, LoadingSkeleton, StatusIndicator } from '../components/UIPrimitives';
import { formatDisplayDate, formatDisplayDateTime, getTodayIsoInTimezone } from '../utils/date';

export function DailyReportsPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';
  const todayIso = getTodayIsoInTimezone(timezone);

  const [date, setDate] = useState(todayIso);
  const [completedWork, setCompletedWork] = useState('');
  const [effortHours, setEffortHours] = useState('');
  const [challenges, setChallenges] = useState('');
  const [ongoingWork, setOngoingWork] = useState('');
  const [nextObjectives, setNextObjectives] = useState('');
  const [ideas, setIdeas] = useState('');
  const [relatedProjectId, setRelatedProjectId] = useState('');
  const [relatedTaskId, setRelatedTaskId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<string | null>(null);

  const [filterMember, setFilterMember] = useState('all');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});

  const members = snapshot?.members || [];
  const projects = snapshot?.projects || [];
  const tasks = snapshot?.tasks || [];
  const reports = snapshot?.dailyReports || [];

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const missingTodayMembers = useMemo(() => {
    const todayAuthors = new Set(reports.filter((r) => r.date === todayIso).map((r) => r.authorUid));
    return members.filter((m) => m.isActive && !todayAuthors.has(m.uid));
  }, [members, reports, todayIso]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => (filterMember === 'all' ? true : r.authorUid === filterMember));
  }, [reports, filterMember]);

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSubmitting(true);
    setSubmittedConfirmation(null);

    try {
      await qentavoApi.submitReport(user.uid, {
        date,
        completedWork,
        effortHours: effortHours ? Number(effortHours) : undefined,
        challenges,
        ongoingWork,
        nextObjectives,
        ideas,
        relatedProjectId: relatedProjectId || undefined,
        relatedTaskId: relatedTaskId || undefined,
      });
      setCompletedWork('');
      setEffortHours('');
      setChallenges('');
      setOngoingWork('');
      setNextObjectives('');
      setIdeas('');
      setSubmittedConfirmation(
        `Daily work report for ${formatDisplayDate(date, dateFormat)} has been recorded.`
      );
      pushToast('success', 'Daily work report submitted.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to submit daily report.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveFeedback(reportId: string, authorUid: string) {
    if (!user?.uid) return;
    const feedback = feedbackDrafts[reportId] ?? '';
    try {
      await qentavoApi.reviewReport(user.uid, reportId, authorUid, {
        adminFeedback: feedback,
        reviewStatus: 'reviewed',
      });
      pushToast('success', 'Report marked as reviewed.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to submit feedback.');
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-semibold text-white">Daily Work Reports</h2>
        <p className="text-sm text-slate-400">
          Structured chronological log of daily progress, challenges, and next objectives.
        </p>
      </div>

      {/* Admin Today's Submission Status */}
      {isAdmin && (
        <section className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Today&apos;s Submission Coverage ({formatDisplayDate(todayIso, dateFormat)})
            </h3>
            <span className="text-xs font-mono-tabular text-slate-400">
              {members.filter((m) => m.isActive).length - missingTodayMembers.length} /{' '}
              {members.filter((m) => m.isActive).length} active members submitted
            </span>
          </div>
          {missingTodayMembers.length > 0 ? (
            <p className="text-xs text-amber-400">
              Awaiting report from:{' '}
              {missingTodayMembers.map((m) => `${m.displayName} (${m.memberId})`).join(' · ')}
            </p>
          ) : (
            <p className="text-xs text-emerald-400">All active members have submitted today&apos;s report.</p>
          )}
        </section>
      )}

      {/* Structured Daily Report Form */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">Submit Work Update</h3>
          <span className="text-xs font-mono-tabular text-slate-400">
            Author: {user?.displayName} ({user?.memberId})
          </span>
        </div>

        {submittedConfirmation && (
          <div
            role="status"
            className="p-3.5 rounded-lg bg-emerald-950/35 border border-emerald-800/60 text-sm text-emerald-200 flex items-center gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{submittedConfirmation}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rpt-date" className="block text-xs font-medium text-slate-300">
                Report Date
              </label>
              <input
                id="rpt-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-hours" className="block text-xs font-medium text-slate-300">
                Effort Hours (Optional)
              </label>
              <input
                id="rpt-hours"
                type="number"
                step="0.5"
                min={0}
                max={24}
                placeholder="e.g. 6.5"
                value={effortHours}
                onChange={(e) => setEffortHours(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-project" className="block text-xs font-medium text-slate-300">
                Related Project
              </label>
              <select
                id="rpt-project"
                value={relatedProjectId}
                onChange={(e) => setRelatedProjectId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-task" className="block text-xs font-medium text-slate-300">
                Related Task
              </label>
              <select
                id="rpt-task"
                value={relatedTaskId}
                onChange={(e) => setRelatedTaskId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              >
                <option value="">None</option>
                {tasks
                  .filter((t) => !t.isArchived)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rpt-completed" className="block text-xs font-medium text-slate-300">
              Work Completed
            </label>
            <textarea
              id="rpt-completed"
              required
              minLength={3}
              maxLength={3000}
              rows={3}
              placeholder="Detail concrete deliverables and progress achieved..."
              value={completedWork}
              onChange={(e) => setCompletedWork(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rpt-ongoing" className="block text-xs font-medium text-slate-300">
                Work in Progress
              </label>
              <textarea
                id="rpt-ongoing"
                rows={2}
                maxLength={2000}
                placeholder="Tasks currently underway..."
                value={ongoingWork}
                onChange={(e) => setOngoingWork(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-challenges" className="block text-xs font-medium text-slate-300">
                Current Challenges / Blockers
              </label>
              <textarea
                id="rpt-challenges"
                rows={2}
                maxLength={2000}
                placeholder="Any technical, operational, or coordination blockers..."
                value={challenges}
                onChange={(e) => setChallenges(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-next" className="block text-xs font-medium text-slate-300">
                Tomorrow&apos;s Objectives
              </label>
              <textarea
                id="rpt-next"
                rows={2}
                maxLength={2000}
                placeholder="Planned priorities for the next workday..."
                value={nextObjectives}
                onChange={(e) => setNextObjectives(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rpt-ideas" className="block text-xs font-medium text-slate-300">
                Ideas &amp; Suggestions
              </label>
              <textarea
                id="rpt-ideas"
                rows={2}
                maxLength={2000}
                placeholder="Process improvements or observations..."
                value={ideas}
                onChange={(e) => setIdeas(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-semibold bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors disabled:opacity-50 min-h-[42px]"
            >
              {submitting ? 'Submitting Report...' : 'Submit Daily Report'}
            </button>
          </div>
        </form>
      </section>

      {/* Historical Reports Feed */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white">
            {isAdmin ? 'Organisational Report History' : 'My Report History'}
          </h3>
          {isAdmin && (
            <div>
              <label htmlFor="rpt-filter-member" className="sr-only">
                Filter reports by member
              </label>
              <select
                id="rpt-filter-member"
                value={filterMember}
                onChange={(e) => setFilterMember(e.target.value)}
                className="px-3 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-white min-h-[38px]"
              >
                <option value="all">All Members</option>
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.memberId})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {filteredReports.length === 0 ? (
          <EmptyState
            title="No Reports Recorded"
            description="Submitted daily reports remain permanently preserved in chronological order."
          />
        ) : (
          <div className="space-y-4">
            {filteredReports.map((rpt) => {
              const author = memberMap.get(rpt.authorUid);
              const project = rpt.relatedProjectId ? projectMap.get(rpt.relatedProjectId) : undefined;
              return (
                <article
                  key={rpt.id}
                  className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/70">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-300">
                      <span className="font-semibold text-white">
                        {author?.displayName || rpt.memberId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{rpt.memberId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(rpt.date, dateFormat)}</span>
                      {rpt.effortHours !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rpt.effortHours} hrs</span>
                        </>
                      )}
                      {project && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{project.name}</span>
                        </>
                      )}
                    </div>
                    <StatusIndicator
                      tone={rpt.reviewStatus === 'reviewed' ? 'success' : 'info'}
                      label={rpt.reviewStatus === 'reviewed' ? 'Reviewed' : 'Submitted'}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1">Work Completed</p>
                      <p className="text-slate-200 whitespace-pre-wrap">{rpt.completedWork}</p>
                    </div>
                    {rpt.ongoingWork && (
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1">Work in Progress</p>
                        <p className="text-slate-300 whitespace-pre-wrap">{rpt.ongoingWork}</p>
                      </div>
                    )}
                    {rpt.challenges && (
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1">Challenges</p>
                        <p className="text-amber-200/90 whitespace-pre-wrap">{rpt.challenges}</p>
                      </div>
                    )}
                    {rpt.nextObjectives && (
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1">Tomorrow&apos;s Objectives</p>
                        <p className="text-slate-300 whitespace-pre-wrap">{rpt.nextObjectives}</p>
                      </div>
                    )}
                    {rpt.ideas && (
                      <div className="md:col-span-2">
                        <p className="text-xs font-medium text-slate-400 mb-1">Ideas &amp; Suggestions</p>
                        <p className="text-slate-300 whitespace-pre-wrap">{rpt.ideas}</p>
                      </div>
                    )}
                  </div>

                  {rpt.adminFeedback && (
                    <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Review Feedback: </span>
                      {rpt.adminFeedback}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="pt-2 flex flex-col sm:flex-row gap-2">
                      <label htmlFor={`fb-${rpt.id}`} className="sr-only">
                        Review feedback for {rpt.id}
                      </label>
                      <input
                        id={`fb-${rpt.id}`}
                        type="text"
                        placeholder="Add review note or feedback..."
                        value={feedbackDrafts[rpt.id] ?? rpt.adminFeedback ?? ''}
                        onChange={(e) =>
                          setFeedbackDrafts((prev) => ({ ...prev, [rpt.id]: e.target.value }))
                        }
                        className="flex-1 px-3 py-2 text-xs bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[38px]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveFeedback(rpt.id, rpt.authorUid)}
                        className="px-3.5 py-2 text-xs font-medium bg-slate-200 text-slate-950 rounded-lg hover:bg-white min-h-[38px] shrink-0"
                      >
                        Mark Reviewed
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] font-mono-tabular text-slate-500">
                    Recorded {formatDisplayDateTime(rpt.createdAt, timezone, dateFormat)}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
