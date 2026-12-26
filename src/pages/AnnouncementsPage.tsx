import React, { useMemo, useState } from 'react';
import { Pin, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  StatusIndicator,
} from '../components/UIPrimitives';
import { formatDisplayDateTime } from '../utils/date';
import { ANNOUNCEMENT_PRIORITIES } from '../utils/validation';
import type { AnnouncementPriority, AnnouncementRecord } from '../types/qentavo';

export function AnnouncementsPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementRecord | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementRecord | null>(null);

  const members = snapshot?.members || [];
  const announcements = snapshot?.announcements || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  const sorted = useMemo(() => {
    return [...announcements].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [announcements]);

  function openCreate() {
    setEditing(null);
    setTitle('');
    setDescription('');
    setPriority('normal');
    setIsPinned(false);
    setModalOpen(true);
  }

  function openEdit(ann: AnnouncementRecord) {
    setEditing(ann);
    setTitle(ann.title);
    setDescription(ann.description);
    setPriority(ann.priority);
    setIsPinned(ann.isPinned);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSaving(true);
    try {
      if (editing) {
        await qentavoApi.updateAnnouncement(user.uid, editing.id, {
          title,
          description,
          priority,
          isPinned,
        });
        pushToast('success', 'Announcement updated.');
      } else {
        await qentavoApi.createAnnouncement(
          user.uid,
          members.map((m) => m.uid),
          { title, description, priority, isPinned }
        );
        pushToast('success', 'Official announcement published.');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save announcement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !user?.uid) return;
    setSaving(true);
    try {
      await qentavoApi.deleteAnnouncement(user.uid, deleteTarget.id);
      pushToast('success', 'Announcement removed.');
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to delete announcement.');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Announcements</h2>
          <p className="text-sm text-slate-400">
            Official directives and organisational notices across QENTAVO.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="q-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl min-h-[42px] shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Publish Announcement</span>
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="No Announcements Published"
          description="Official organisation-wide directives and pinned notices appear here."
          actionLabel={isAdmin ? 'Publish First Announcement' : undefined}
          onAction={isAdmin ? openCreate : undefined}
        />
      ) : (
        <div className="space-y-4">
          {sorted.map((ann) => {
            const author = memberMap.get(ann.createdBy);
            return (
              <article
                key={ann.id}
                className="q-surface-interactive p-5 sm:p-6 rounded-2xl space-y-3 relative overflow-hidden"
              >
                {ann.isPinned && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/55 to-transparent"
                  />
                )}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-400">
                      <span className="text-slate-200">{author?.displayName || 'QENTAVO'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDateTime(ann.createdAt, timezone, dateFormat)}</span>
                      {ann.isPinned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-blue-300">
                            <Pin className="w-3 h-3" aria-hidden="true" />
                            <span>Pinned</span>
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-white">{ann.title}</h3>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <StatusIndicator
                      tone={
                        ann.priority === 'urgent'
                          ? 'danger'
                          : ann.priority === 'important'
                          ? 'warning'
                          : 'info'
                      }
                      label={ann.priority.charAt(0).toUpperCase() + ann.priority.slice(1)}
                    />
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(ann)}
                          className="q-btn-secondary px-3 py-1.5 text-xs font-medium rounded-xl min-h-[38px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ann)}
                          className="q-btn-danger px-3 py-1.5 text-xs font-medium rounded-xl min-h-[38px]"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {ann.description}
                </p>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="q-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ann-modal-title"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="q-modal-panel w-full max-w-lg rounded-2xl p-6 space-y-4"
          >
            <h3 id="ann-modal-title" className="font-display text-lg font-semibold text-white">
              {editing ? 'Edit Announcement' : 'Publish Official Announcement'}
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="ann-title" className="block text-xs font-medium text-slate-300">
                Title
              </label>
              <input
                id="ann-title"
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ann-desc" className="block text-xs font-medium text-slate-300">
                Message Body
              </label>
              <textarea
                id="ann-desc"
                required
                minLength={3}
                maxLength={4000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1.5">
                <label htmlFor="ann-prio" className="block text-xs font-medium text-slate-300">
                  Priority
                </label>
                <select
                  id="ann-prio"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                  className="q-input w-full px-3 py-2.5 text-sm rounded-xl min-h-[42px]"
                >
                  {ANNOUNCEMENT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="w-4 h-4 rounded accent-blue-500"
                />
                <span>Pin to top of announcements</span>
              </label>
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
                {saving ? 'Publishing...' : editing ? 'Save Changes' : 'Publish'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Announcement"
        message={`Delete announcement "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        destructive
        busy={saving}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
