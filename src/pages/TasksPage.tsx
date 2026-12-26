import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  StatusIndicator,
} from '../components/UIPrimitives';
import { formatDisplayDate, getTodayIsoInTimezone } from '../utils/date';
import { TASK_PRIORITIES, TASK_STATUSES } from '../utils/validation';
import type { TaskPriority, TaskRecord, TaskStatus } from '../types/qentavo';

const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  under_review: 'Under Review',
  completed: 'Completed',
  blocked: 'Blocked',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

function statusTone(status: TaskStatus): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'completed') return 'success';
  if (status === 'blocked') return 'danger';
  if (status === 'under_review') return 'warning';
  if (status === 'in_progress') return 'info';
  return 'neutral';
}

export function TasksPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'deadline' | 'updated' | 'priority'>('deadline');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAssignee, setFormAssignee] = useState('qnt-002');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formStatus, setFormStatus] = useState<TaskStatus>('not_started');
  const [formProgress, setFormProgress] = useState(0);
  const [formProjectId, setFormProjectId] = useState('');
  const [formDeadline, setFormDeadline] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TaskRecord | null>(null);

  const members = snapshot?.members || [];
  const projects = snapshot?.projects || [];
  const tasks = snapshot?.tasks || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const priorityRank: Record<TaskPriority, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3,
    };

    return tasks
      .filter((t) => (showArchived ? t.isArchived : !t.isArchived))
      .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
      .filter((t) => (priorityFilter === 'all' ? true : t.priority === priorityFilter))
      .filter((t) => (assigneeFilter === 'all' ? true : t.assignedTo === assigneeFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'priority') return priorityRank[a.priority] - priorityRank[b.priority];
        if (sortBy === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
        return a.deadline.localeCompare(b.deadline);
      });
  }, [tasks, showArchived, statusFilter, priorityFilter, assigneeFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const pagedTasks = filteredTasks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function openCreateModal() {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormAssignee(members.find((m) => m.isActive)?.uid || 'qnt-002');
    setFormPriority('medium');
    setFormStatus('not_started');
    setFormProgress(0);
    setFormProjectId('');
    setFormDeadline(getTodayIsoInTimezone(timezone));
    setModalOpen(true);
  }

  function openEditModal(task: TaskRecord) {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDesc(task.description);
    setFormAssignee(task.assignedTo);
    setFormPriority(task.priority);
    setFormStatus(task.status);
    setFormProgress(task.progress);
    setFormProjectId(task.projectId);
    setFormDeadline(task.deadline);
    setModalOpen(true);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSubmitting(true);
    try {
      if (editingTask) {
        await qentavoApi.updateTask(user.uid, editingTask.id, {
          title: formTitle,
          description: formDesc,
          assignedTo: formAssignee,
          priority: formPriority,
          status: formStatus,
          progress: formProgress,
          projectId: formProjectId,
          deadline: formDeadline,
        });
        pushToast('success', 'Task updated.');
      } else {
        await qentavoApi.createTask(user.uid, {
          title: formTitle,
          description: formDesc,
          assignedTo: formAssignee,
          priority: formPriority,
          status: formStatus,
          progress: formProgress,
          projectId: formProjectId,
          deadline: formDeadline,
        });
        pushToast('success', 'Task created and assigned.');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMemberProgressChange(task: TaskRecord, status: TaskStatus, progress: number) {
    if (!user?.uid) return;
    try {
      await qentavoApi.updateTask(user.uid, task.id, {
        status,
        progress: status === 'completed' ? 100 : progress,
      });
      pushToast('success', 'Task status updated.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update task.');
    }
  }

  async function handleArchiveToggle(task: TaskRecord) {
    if (!user?.uid) return;
    try {
      await qentavoApi.updateTask(user.uid, task.id, { isArchived: !task.isArchived });
      pushToast('success', task.isArchived ? 'Task restored.' : 'Task archived.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !user?.uid) return;
    setSubmitting(true);
    try {
      await qentavoApi.deleteTask(user.uid, deleteTarget.id);
      pushToast('success', 'Task permanently removed.');
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to delete task.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Task Operations</h2>
          <p className="text-sm text-slate-400">
            Track assigned deliverables, priorities, progress percentages, and deadlines.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px] shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create Task</span>
          </button>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <label htmlFor="task-search" className="sr-only">
            Search tasks
          </label>
          <input
            id="task-search"
            type="search"
            placeholder="Search by title, ID, or description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500 min-h-[40px]"
          />
        </div>

        <div>
          <label htmlFor="filter-status" className="sr-only">
            Filter by status
          </label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="all">All Statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-priority" className="sr-only">
            Filter by priority
          </label>
          <select
            id="filter-priority"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="all">All Priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-assignee" className="sr-only">
            Filter by member
          </label>
          <select
            id="filter-assignee"
            value={assigneeFilter}
            onChange={(e) => {
              setAssigneeFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="all">All Members</option>
            {members.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName} ({m.memberId})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="sort-tasks" className="sr-only">
            Sort tasks
          </label>
          <select
            id="sort-tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'deadline' | 'updated' | 'priority')}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="deadline">Sort: Deadline</option>
            <option value="priority">Sort: Priority</option>
            <option value="updated">Sort: Recently Updated</option>
          </select>
        </div>
      </div>

      {isAdmin && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowArchived((v) => !v);
              setPage(1);
            }}
            className="text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4"
          >
            {showArchived ? 'View Active Tasks' : 'View Archived Tasks'}
          </button>
        </div>
      )}

      {pagedTasks.length === 0 ? (
        <EmptyState
          title="No Matching Tasks"
          description={
            tasks.length === 0
              ? 'No tasks have been created yet.'
              : 'Adjust your search or filters to view other tasks.'
          }
          actionLabel={isAdmin && tasks.length === 0 ? 'Create First Task' : undefined}
          onAction={isAdmin && tasks.length === 0 ? openCreateModal : undefined}
        />
      ) : (
        <div className="space-y-3">
          {pagedTasks.map((task) => {
            const assignee = memberMap.get(task.assignedTo);
            const project = projectMap.get(task.projectId);
            const canMemberUpdate = !task.isArchived && task.assignedTo === user?.uid;

            return (
              <article
                key={task.id}
                className="p-4 sm:p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-400">
                      <span>{task.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{PRIORITY_LABELS[task.priority]} Priority</span>
                      <span aria-hidden="true">·</span>
                      <span>Due {formatDisplayDate(task.deadline, dateFormat)}</span>
                      {project && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Project: {project.name}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-white">{task.title}</h3>
                    {task.description && (
                      <p className="text-sm text-slate-300 leading-relaxed">{task.description}</p>
                    )}
                    <p className="text-xs text-slate-400">
                      Assigned to:{' '}
                      <span className="text-slate-200 font-medium">
                        {assignee ? `${assignee.displayName} (${assignee.memberId})` : task.assignedTo}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    <StatusIndicator tone={statusTone(task.status)} label={STATUS_LABELS[task.status]} />
                    <span className="text-xs font-mono-tabular text-slate-300">
                      {task.progress}%
                    </span>

                    {(isAdmin || canMemberUpdate) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`task-st-${task.id}`} className="sr-only">
                          Status for {task.title}
                        </label>
                        <select
                          id={`task-st-${task.id}`}
                          value={task.status}
                          onChange={(e) =>
                            void handleMemberProgressChange(
                              task,
                              e.target.value as TaskStatus,
                              task.progress
                            )
                          }
                          className="px-2.5 py-1.5 text-xs bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[38px]"
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>

                        <label htmlFor={`task-pr-${task.id}`} className="sr-only">
                          Progress percentage for {task.title}
                        </label>
                        <input
                          id={`task-pr-${task.id}`}
                          type="number"
                          min={0}
                          max={100}
                          defaultValue={task.progress}
                          onBlur={(e) => {
                            const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            if (val !== task.progress) {
                              void handleMemberProgressChange(task, task.status, val);
                            }
                          }}
                          className="w-16 px-2 py-1.5 text-xs font-mono-tabular bg-[#060911] border border-slate-700 rounded-lg text-white text-right min-h-[38px]"
                        />
                      </div>
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-slate-500 min-h-[38px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleArchiveToggle(task)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:border-slate-500 min-h-[38px]"
                        >
                          {task.isArchived ? 'Restore' : 'Archive'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          className="px-3 py-1.5 text-xs font-medium text-red-300 border border-red-800/70 rounded-lg hover:bg-red-950/40 min-h-[38px]"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      task.status === 'completed' ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              </article>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
              <span className="font-mono-tabular">
                Page {page} of {totalPages} ({filteredTasks.length} tasks)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 min-h-[36px]"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 min-h-[36px]"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Task Modal (Admin) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
        >
          <form
            onSubmit={(e) => void handleFormSubmit(e)}
            className="w-full max-w-xl bg-[#0B1120] border border-slate-700 rounded-xl p-6 space-y-4"
          >
            <h3 id="task-modal-title" className="text-lg font-semibold text-white">
              {editingTask ? 'Edit Task' : 'Create & Assign Task'}
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="task-title" className="block text-xs font-medium text-slate-300">
                Task Title
              </label>
              <input
                id="task-title"
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="task-desc" className="block text-xs font-medium text-slate-300">
                Description
              </label>
              <textarea
                id="task-desc"
                rows={3}
                maxLength={2500}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="task-assignee" className="block text-xs font-medium text-slate-300">
                  Assigned Member
                </label>
                <select
                  id="task-assignee"
                  value={formAssignee}
                  onChange={(e) => setFormAssignee(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.memberId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="task-project" className="block text-xs font-medium text-slate-300">
                  Project Association
                </label>
                <select
                  id="task-project"
                  value={formProjectId}
                  onChange={(e) => setFormProjectId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                >
                  <option value="">Independent Task</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="task-priority" className="block text-xs font-medium text-slate-300">
                  Priority
                </label>
                <select
                  id="task-priority"
                  value={formPriority}
                  onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="task-deadline" className="block text-xs font-medium text-slate-300">
                  Deadline
                </label>
                <input
                  id="task-deadline"
                  type="date"
                  required
                  value={formDeadline}
                  onChange={(e) => setFormDeadline(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="task-status" className="block text-xs font-medium text-slate-300">
                  Status
                </label>
                <select
                  id="task-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TaskStatus)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="task-progress" className="block text-xs font-medium text-slate-300">
                  Progress (0-100%)
                </label>
                <input
                  id="task-progress"
                  type="number"
                  min={0}
                  max={100}
                  value={formProgress}
                  onChange={(e) => setFormProgress(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-300 bg-slate-900 border border-slate-700 rounded-lg min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white min-h-[40px]"
              >
                {submitting ? 'Saving...' : editingTask ? 'Save Changes' : 'Assign Task'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Task Permanently"
        message={`Delete "${deleteTarget?.title}"? This removes the task record permanently. Consider archiving instead to retain history.`}
        confirmLabel="Delete Task"
        destructive
        busy={submitting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
