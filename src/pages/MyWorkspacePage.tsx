import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { EmptyState, LoadingSkeleton, StatusIndicator } from '../components/UIPrimitives';
import { formatDisplayDate, formatDisplayDateTime } from '../utils/date';
import { computeMemberContributions } from '../utils/metrics';
import type { TaskStatus } from '../types/qentavo';

const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  under_review: 'Under Review',
  completed: 'Completed',
  blocked: 'Blocked',
};

export function MyWorkspacePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const myTasks = useMemo(
    () =>
      (snapshot?.tasks || []).filter(
        (t) => t.assignedTo === user?.uid && !t.isArchived
      ),
    [snapshot?.tasks, user?.uid]
  );

  const myReports = useMemo(
    () => (snapshot?.dailyReports || []).filter((r) => r.authorUid === user?.uid),
    [snapshot?.dailyReports, user?.uid]
  );

  const myContribution = useMemo(() => {
    if (!snapshot || !user) return null;
    return (
      computeMemberContributions(
        [user],
        snapshot.tasks,
        snapshot.dailyReports,
        snapshot.projects,
        snapshot.ideas
      )[0] || null
    );
  }, [snapshot, user]);

  async function handleQuickTaskUpdate(taskId: string, status: TaskStatus, progress: number) {
    if (!user?.uid) return;
    setUpdatingId(taskId);
    try {
      await qentavoApi.updateTask(user.uid, taskId, {
        status,
        progress: status === 'completed' ? 100 : progress,
      });
      pushToast('success', 'Task progress updated.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update task.');
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-8">
      <section className="q-surface rounded-2xl p-5 sm:p-6 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/45 to-transparent"
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono-tabular text-blue-300/90">
              {user?.memberId} · @{user?.username}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              {user?.displayName}&apos;s Workspace
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/reports"
              className="q-btn-primary px-4 py-2.5 text-sm font-semibold rounded-xl min-h-[42px] inline-flex items-center whitespace-nowrap"
            >
              Submit Daily Update
            </Link>
          </div>
        </div>
      </section>

      {/* Personal Contribution Summary */}
      {myContribution && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4" aria-label="Personal Contribution Metrics">
          <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
            <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
              Assigned Tasks
            </span>
            <p className="text-2xl sm:text-3xl font-display font-semibold text-white tabular-nums">
              {myContribution.tasksAssigned}
            </p>
          </div>
          <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
            <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
              Completed Tasks
            </span>
            <p className="text-2xl sm:text-3xl font-display font-semibold text-emerald-400 tabular-nums">
              {myContribution.tasksCompleted}
            </p>
          </div>
          <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
            <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
              Reports Submitted
            </span>
            <p className="text-2xl sm:text-3xl font-display font-semibold text-blue-400 tabular-nums">
              {myContribution.reportsSubmitted}
            </p>
          </div>
          <div className="q-surface-interactive p-4 sm:p-5 rounded-xl space-y-2">
            <span className="block text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
              Ideas Submitted
            </span>
            <p className="text-2xl sm:text-3xl font-display font-semibold text-white tabular-nums">
              {myContribution.ideasSubmitted}
            </p>
          </div>
        </section>
      )}

      {/* Responsibilities */}
      <section className="q-surface p-5 sm:p-6 rounded-2xl space-y-3.5">
        <h3 className="text-base font-semibold text-white">Assigned Responsibilities</h3>
        {user?.responsibilities && user.responsibilities.length > 0 ? (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-slate-200">
            {user.responsibilities.map((resp, idx) => (
              <li
                key={idx}
                className="px-3.5 py-2.5 rounded-xl q-subsurface flex items-start gap-2.5"
              >
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" aria-hidden="true" />
                <span>{resp}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No formal responsibilities listed yet.</p>
        )}
      </section>

      {/* My Assigned Tasks */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">My Assigned Tasks</h3>
          <Link to="/tasks" className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors">
            Open Full Task Board
          </Link>
        </div>

        {myTasks.length === 0 ? (
          <EmptyState
            title="No Assigned Tasks"
            description="Tasks assigned to you appear here with live progress controls."
          />
        ) : (
          <div className="space-y-3">
            {myTasks.map((task) => (
              <div
                key={task.id}
                className="q-surface-interactive p-4 sm:p-5 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-400">
                    <span className="text-blue-300/90">{task.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>Priority: {task.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span>Deadline: {formatDisplayDate(task.deadline, dateFormat)}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-white">{task.title}</h4>
                  {task.description && (
                    <p className="text-xs text-slate-400 line-clamp-2">{task.description}</p>
                  )}
                  <div className="w-full max-w-xs h-1.5 bg-slate-800/80 rounded-full overflow-hidden pt-0">
                    <div
                      className={`h-full transition-all duration-300 ${
                        task.status === 'completed' ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, task.progress))}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <label className="sr-only" htmlFor={`ws-status-${task.id}`}>
                    Task status for {task.title}
                  </label>
                  <select
                    id={`ws-status-${task.id}`}
                    disabled={updatingId === task.id}
                    value={task.status}
                    onChange={(e) =>
                      void handleQuickTaskUpdate(task.id, e.target.value as TaskStatus, task.progress)
                    }
                    className="q-input px-3 py-2 text-xs rounded-xl min-h-[40px]"
                  >
                    {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor={`ws-prog-${task.id}`}>
                      Progress percent for {task.title}
                    </label>
                    <input
                      id={`ws-prog-${task.id}`}
                      type="number"
                      min={0}
                      max={100}
                      disabled={updatingId === task.id}
                      defaultValue={task.progress}
                      onBlur={(e) => {
                        const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                        if (val !== task.progress) {
                          void handleQuickTaskUpdate(task.id, task.status, val);
                        }
                      }}
                      className="q-input w-20 px-2.5 py-2 text-xs font-mono-tabular rounded-xl text-right min-h-[40px]"
                    />
                    <span className="text-xs text-slate-400">%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Personal Report History */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-white">My Recent Daily Reports</h3>
        {myReports.length === 0 ? (
          <EmptyState
            title="No Daily Reports Submitted"
            description="Record your completed work, challenges, and next objectives in Daily Reports."
            actionLabel="Write Daily Report"
            onAction={() => navigate('/reports')}
          />
        ) : (
          <div className="q-surface divide-y divide-slate-800/70 rounded-2xl overflow-hidden">
            {myReports.slice(0, 5).map((rpt) => (
              <div key={rpt.id} className="p-4 sm:p-5 space-y-1.5 hover:bg-slate-800/20 transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular text-blue-300/90">
                    {formatDisplayDate(rpt.date, dateFormat)}
                  </span>
                  <StatusIndicator
                    tone={rpt.reviewStatus === 'reviewed' ? 'success' : 'info'}
                    label={rpt.reviewStatus === 'reviewed' ? 'Reviewed' : 'Submitted'}
                  />
                </div>
                <p className="text-sm text-slate-200">{rpt.completedWork}</p>
                {rpt.adminFeedback && (
                  <p className="text-xs text-slate-400 pt-1">
                    Review Feedback: {rpt.adminFeedback}
                  </p>
                )}
                <p className="text-[11px] font-mono-tabular text-slate-500">
                  Logged {formatDisplayDateTime(rpt.createdAt, timezone, dateFormat)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
