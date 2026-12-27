import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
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
import { computeProjectProgress } from '../utils/metrics';
import { PROJECT_STATUSES } from '../utils/validation';
import type { ProjectMilestone, ProjectRecord, ProjectStatus } from '../types/qentavo';

const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On Hold',
  completed: 'Completed',
  archived: 'Archived',
};

export function ProjectsPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberUids, setMemberUids] = useState<string[]>([]);
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const members = snapshot?.members || [];
  const projects = snapshot?.projects || [];
  const tasks = snapshot?.tasks || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  function openCreate() {
    const today = getTodayIsoInTimezone(timezone);
    setEditing(null);
    setName('');
    setDescription('');
    setMemberUids(members.map((m) => m.uid));
    setStatus('active');
    setStartDate(today);
    setDeadline(today);
    setNotes('');
    setMilestones([]);
    setModalOpen(true);
  }

  function openEdit(project: ProjectRecord) {
    setEditing(project);
    setName(project.name);
    setDescription(project.description);
    setMemberUids(project.memberUids);
    setStatus(project.status);
    setStartDate(project.startDate);
    setDeadline(project.deadline);
    setNotes(project.notes);
    setMilestones(project.milestones);
    setModalOpen(true);
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSaving(true);
    try {
      if (editing) {
        await qentavoApi.updateProject(user.uid, editing.id, {
          name,
          description,
          memberUids,
          status,
          startDate,
          deadline,
          notes,
          milestones,
        });
        pushToast('success', 'Project updated.');
      } else {
        await qentavoApi.createProject(user.uid, {
          name,
          description,
          memberUids,
          status,
          startDate,
          deadline,
          notes,
          milestones,
        });
        pushToast('success', 'Project created.');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleMilestone(project: ProjectRecord, milestoneId: string) {
    if (!user?.uid) return;
    const updated = project.milestones.map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m
    );
    try {
      await qentavoApi.updateProject(user.uid, project.id, { milestones: updated });
      pushToast('success', 'Milestone updated.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update milestone.');
    }
  }

  async function handleSaveNotes(project: ProjectRecord) {
    if (!user?.uid) return;
    const nextNotes = noteDrafts[project.id] ?? project.notes;
    try {
      await qentavoApi.updateProject(user.uid, project.id, { notes: nextNotes });
      pushToast('success', 'Project notes saved.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save notes.');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !user?.uid) return;
    setSaving(true);
    try {
      await qentavoApi.deleteProject(user.uid, deleteTarget.id);
      pushToast('success', 'Project deleted.');
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to delete project.');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Shared Projects</h2>
          <p className="text-sm text-slate-400">
            Collaborative workspaces linking team members, milestones, tasks, and shared notes.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="q-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl min-h-[42px] shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Project</span>
          </button>
        )}
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No Projects Created"
          description="Shared projects coordinate milestones, task assignments, and team collaboration."
          actionLabel={isAdmin ? 'Create First Project' : undefined}
          onAction={isAdmin ? openCreate : undefined}
        />
      ) : (
        <div className="space-y-5">
          {projects.map((project) => {
            const progress = computeProjectProgress(project, tasks);
            const projectTasks = tasks.filter((t) => t.projectId === project.id && !t.isArchived);
            const canCollaborate =
              isAdmin ||
              (project.status !== 'archived' &&
                (project.ownerUid === user?.uid || project.memberUids.includes(user?.uid || '')));

            return (
              <article
                key={project.id}
                className="q-surface-interactive p-5 sm:p-6 rounded-2xl space-y-5"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-400">
                      <span className="text-blue-300/90">{project.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDisplayDate(project.startDate, dateFormat)} to{' '}
                        {formatDisplayDate(project.deadline, dateFormat)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{projectTasks.length} linked tasks</span>
                    </div>
                    <h3 className="font-display text-xl font-semibold text-white">{project.name}</h3>
                    {project.description && (
                      <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                        {project.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-400">
                      Team:{' '}
                      <span className="text-slate-200">
                        {project.memberUids
                          .map((uid) => memberMap.get(uid)?.displayName || uid)
                          .join(' · ')}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <StatusIndicator
                      tone={
                        project.status === 'completed'
                          ? 'success'
                          : project.status === 'on_hold'
                          ? 'warning'
                          : 'info'
                      }
                      label={PROJECT_STATUS_LABELS[project.status]}
                    />
                    <span className="text-sm font-mono-tabular font-semibold text-white">
                      {progress}%
                    </span>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(project)}
                          className="q-btn-secondary px-3 py-1.5 text-xs font-medium rounded-xl min-h-[38px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(project)}
                          className="q-btn-danger px-3 py-1.5 text-xs font-medium rounded-xl min-h-[38px]"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-800/80 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      project.status === 'completed' ? 'bg-emerald-500' : 'bg-blue-500'
                    }`}
                    style={{ width: `${progress}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
                  {/* Milestones */}
                  <div className="space-y-2.5">
                    <h4 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-slate-400">
                      Milestones
                    </h4>
                    {project.milestones.length === 0 ? (
                      <p className="text-xs text-slate-500">No milestones defined yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {project.milestones.map((ms) => (
                          <li
                            key={ms.id}
                            className="q-subsurface flex items-center justify-between gap-3 p-3 rounded-xl"
                          >
                            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                disabled={!canCollaborate}
                                checked={ms.completed}
                                onChange={() => void handleToggleMilestone(project, ms.id)}
                                className="w-4 h-4 rounded accent-blue-500"
                              />
                              <span className={ms.completed ? 'line-through text-slate-500' : ''}>
                                {ms.title}
                              </span>
                            </label>
                            <span className="text-xs font-mono-tabular text-slate-400 shrink-0">
                              {formatDisplayDate(ms.dueDate, dateFormat)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Collaborative Notes */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor={`notes-${project.id}`}
                        className="text-[11px] uppercase tracking-[0.08em] font-semibold text-slate-400"
                      >
                        Shared Project Notes
                      </label>
                      {canCollaborate && (
                        <button
                          type="button"
                          onClick={() => void handleSaveNotes(project)}
                          className="text-xs font-medium text-blue-400 hover:text-blue-300 underline underline-offset-4 transition-colors"
                        >
                          Save Notes
                        </button>
                      )}
                    </div>
                    <textarea
                      id={`notes-${project.id}`}
                      rows={3}
                      readOnly={!canCollaborate}
                      value={noteDrafts[project.id] ?? project.notes}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [project.id]: e.target.value }))
                      }
                      placeholder="Shared specifications, decisions, or coordination notes..."
                      className="q-input w-full px-3.5 py-2.5 text-xs rounded-xl"
                    />
                  </div>
                </div>

                {/* Linked Project Tasks */}
                <div className="space-y-2.5 pt-3 border-t border-slate-800/70">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-slate-400">
                      Linked Tasks ({projectTasks.length})
                    </h4>
                    <span className="text-xs font-mono-tabular text-slate-400">
                      {projectTasks.filter((t) => t.status === 'completed').length} completed ·{' '}
                      {projectTasks.filter((t) => t.status !== 'completed').length} pending/active
                    </span>
                  </div>
                  {projectTasks.length === 0 ? (
                    <p className="text-xs text-slate-500">No tasks linked to this project yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {projectTasks.slice(0, 6).map((t) => {
                        const assignee = memberMap.get(t.assignedTo);
                        return (
                          <div
                            key={t.id}
                            className="q-subsurface flex items-center justify-between gap-3 p-3 rounded-xl text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-medium text-white truncate">{t.title}</p>
                              <p className="text-[11px] font-mono-tabular text-slate-400 truncate">
                                {assignee?.displayName || t.assignedTo} · Due{' '}
                                {formatDisplayDate(t.deadline, dateFormat)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <StatusIndicator
                                tone={
                                  t.status === 'completed'
                                    ? 'success'
                                    : t.status === 'blocked'
                                    ? 'danger'
                                    : t.status === 'under_review'
                                    ? 'warning'
                                    : t.status === 'in_progress'
                                    ? 'info'
                                    : 'neutral'
                                }
                                label={`${t.progress}%`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Project Modal */}
      {modalOpen && (
        <div
          className="q-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
        >
          <form
            onSubmit={(e) => void handleSaveProject(e)}
            className="q-modal-panel w-full max-w-2xl rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 id="project-modal-title" className="font-display text-lg font-semibold text-white">
              {editing ? 'Edit Project' : 'Create Shared Project'}
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="prj-name" className="block text-xs font-medium text-slate-300">
                Project Name
              </label>
              <input
                id="prj-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prj-desc" className="block text-xs font-medium text-slate-300">
                Description
              </label>
              <textarea
                id="prj-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prj-status" className="block text-xs font-medium text-slate-300">
                  Status
                </label>
                <select
                  id="prj-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="q-input w-full px-3 py-2.5 text-sm rounded-xl min-h-[42px]"
                >
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {PROJECT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prj-start" className="block text-xs font-medium text-slate-300">
                  Start Date
                </label>
                <input
                  id="prj-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="q-input w-full px-3 py-2.5 text-sm rounded-xl min-h-[42px]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prj-end" className="block text-xs font-medium text-slate-300">
                  Deadline
                </label>
                <input
                  id="prj-end"
                  type="date"
                  required
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="q-input w-full px-3 py-2.5 text-sm rounded-xl min-h-[42px]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-300">Project Members</span>
              <div className="flex flex-wrap gap-2.5">
                {members.map((m) => (
                  <label
                    key={m.uid}
                    className="q-subsurface inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-slate-200 cursor-pointer hover:border-slate-500/50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={memberUids.includes(m.uid)}
                      onChange={(e) => {
                        setMemberUids((prev) =>
                          e.target.checked ? [...prev, m.uid] : prev.filter((id) => id !== m.uid)
                        );
                      }}
                      className="accent-blue-500"
                    />
                    <span>{m.displayName}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">Milestones</span>
                <button
                  type="button"
                  onClick={() =>
                    setMilestones((prev) => [
                      ...prev,
                      {
                        id: `ms_${Date.now()}_${prev.length}`,
                        title: '',
                        dueDate: deadline || startDate,
                        completed: false,
                      },
                    ])
                  }
                  className="text-xs font-medium text-blue-400 hover:text-blue-300 underline underline-offset-4 transition-colors"
                >
                  Add Milestone
                </button>
              </div>
              {milestones.map((ms, idx) => (
                <div key={ms.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    placeholder="Milestone title"
                    value={ms.title}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                      )
                    }
                    className="q-input col-span-7 px-3 py-2 text-xs rounded-xl min-h-[38px]"
                  />
                  <input
                    type="date"
                    required
                    value={ms.dueDate}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, dueDate: e.target.value } : item))
                      )
                    }
                    className="q-input col-span-4 px-2.5 py-2 text-xs rounded-xl min-h-[38px]"
                  />
                  <button
                    type="button"
                    aria-label="Remove milestone"
                    onClick={() => setMilestones((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center p-2 text-slate-400 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="q-btn-secondary px-4 py-2 text-sm rounded-xl min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="q-btn-primary px-4 py-2 text-sm font-semibold rounded-xl min-h-[40px]"
              >
                {saving ? 'Saving...' : editing ? 'Save Project' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Project"
        message={`Permanently delete project "${deleteTarget?.name}"? Linked tasks will remain as independent tasks.`}
        confirmLabel="Delete Project"
        destructive
        busy={saving}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
