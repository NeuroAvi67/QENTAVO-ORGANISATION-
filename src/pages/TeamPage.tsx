import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import {
  ConfirmDialog,
  LoadingSkeleton,
  MemberMonogram,
  StatusIndicator,
} from '../components/UIPrimitives';
import { computeMemberContributions } from '../utils/metrics';
import type { MemberProfile } from '../types/qentavo';

export function TeamPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [queryText, setQueryText] = useState('');
  const [editingMember, setEditingMember] = useState<MemberProfile | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editResponsibilities, setEditResponsibilities] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<MemberProfile | null>(null);
  const [toggling, setToggling] = useState(false);

  const members = snapshot?.members || [];
  const tasks = snapshot?.tasks || [];
  const reports = snapshot?.dailyReports || [];
  const projects = snapshot?.projects || [];
  const ideas = snapshot?.ideas || [];

  const summaries = useMemo(
    () => computeMemberContributions(members, tasks, reports, projects, ideas),
    [members, tasks, reports, projects, ideas]
  );

  const summaryMap = useMemo(() => new Map(summaries.map((s) => [s.uid, s])), [summaries]);

  const filteredMembers = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.memberId.toLowerCase().includes(q) ||
        m.responsibilities.some((r) => r.toLowerCase().includes(q))
    );
  }, [members, queryText]);

  function openEditModal(member: MemberProfile) {
    setEditingMember(member);
    setEditDisplayName(member.displayName);
    setEditResponsibilities(member.responsibilities.join('\n'));
  }

  async function handleSaveResponsibilities() {
    if (!editingMember) return;
    setSaving(true);
    try {
      const list = editResponsibilities
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      await qentavoApi.adminUpdateMemberProfile(editingMember.uid, {
        displayName: editDisplayName.trim(),
        responsibilities: list,
      });
      pushToast('success', `${editDisplayName.trim()} updated.`);
      setEditingMember(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive() {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      await qentavoApi.adminSetMemberStatus(
        toggleTarget.uid,
        toggleTarget.isActive ? 'disabled' : 'active'
      );
      pushToast(
        'success',
        `${toggleTarget.displayName} ${toggleTarget.isActive ? 'deactivated' : 'activated'}.`
      );
      setToggleTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to change account status.');
    } finally {
      setToggling(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Organisation Directory</h2>
          <p className="text-sm text-slate-400">
            Five predefined QENTAVO members, responsibilities, and measurable workload.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <label htmlFor="team-search" className="sr-only">
            Search team members
          </label>
          <input
            id="team-search"
            type="search"
            placeholder="Search member or responsibility..."
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            className="q-input w-full pl-10 pr-3.5 py-2 text-sm rounded-xl min-h-[42px]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredMembers.map((member) => {
          const stats = summaryMap.get(member.uid);
          const isSelf = member.uid === user?.uid;
          return (
            <article
              key={member.uid}
              className="q-surface-interactive p-5 sm:p-6 rounded-2xl flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <MemberMonogram
                      name={member.displayName}
                      isActive={member.isActive}
                      size="lg"
                    />
                    <div>
                      <h3 className="text-base font-semibold text-white">
                        {member.displayName}{' '}
                        {isSelf && <span className="text-xs text-blue-300 font-normal">(You)</span>}
                      </h3>
                      <p className="text-xs font-mono-tabular text-slate-400">
                        {member.memberId} · @{member.username}
                      </p>
                    </div>
                  </div>
                  <StatusIndicator
                    tone={member.isActive ? 'success' : 'danger'}
                    label={member.isActive ? 'Active' : 'Deactivated'}
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-slate-400">
                    Responsibilities
                  </p>
                  {member.responsibilities.length === 0 ? (
                    <p className="text-xs text-slate-500">No responsibilities assigned.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-200">
                      {member.responsibilities.map((r, i) => (
                        <li key={i} className="leading-relaxed flex items-start gap-2">
                          <span className="mt-1.5 w-1 h-1 rounded-full bg-blue-400 shrink-0" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {stats && (
                  <div className="grid grid-cols-4 gap-2 pt-3.5 border-t border-slate-800/70 text-center">
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-400">Active</p>
                      <p className="text-sm font-mono-tabular font-semibold text-blue-300">
                        {stats.tasksPending + stats.tasksInProgress}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-400">Done</p>
                      <p className="text-sm font-mono-tabular font-semibold text-emerald-400">
                        {stats.tasksCompleted}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-400">Reports</p>
                      <p className="text-sm font-mono-tabular font-semibold text-white">
                        {stats.reportsSubmitted}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[11px] text-slate-400">Projects</p>
                      <p className="text-sm font-mono-tabular font-semibold text-white">
                        {stats.projectsParticipated}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 pt-3.5 border-t border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="q-btn-secondary px-3.5 py-2 text-xs font-medium rounded-xl min-h-[40px]"
                  >
                    Manage Responsibilities
                  </button>
                  {member.uid !== user?.uid && (
                    <button
                      type="button"
                      onClick={() => setToggleTarget(member)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-xl border min-h-[40px] transition-colors ${
                        member.isActive
                          ? 'q-btn-danger'
                          : 'border-emerald-800/70 bg-emerald-950/20 text-emerald-300 hover:bg-emerald-950/45'
                      }`}
                    >
                      {member.isActive ? 'Deactivate Account' : 'Reactivate Account'}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Edit Responsibilities Modal */}
      {editingMember && (
        <div
          className="q-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-member-title"
        >
          <div className="q-modal-panel w-full max-w-lg rounded-2xl p-6 space-y-4">
            <h3 id="edit-member-title" className="font-display text-lg font-semibold text-white">
              Manage {editingMember.username} ({editingMember.memberId})
            </h3>
            <div className="space-y-1.5">
              <label htmlFor="edit-member-name" className="block text-xs font-medium text-slate-300">
                Display Name
              </label>
              <input
                id="edit-member-name"
                type="text"
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl min-h-[42px]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="edit-member-resp" className="block text-xs font-medium text-slate-300">
                Assigned Responsibilities (one per line)
              </label>
              <textarea
                id="edit-member-resp"
                rows={5}
                value={editResponsibilities}
                onChange={(e) => setEditResponsibilities(e.target.value)}
                className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="q-btn-secondary px-4 py-2 text-sm rounded-xl min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveResponsibilities()}
                className="q-btn-primary px-4 py-2 text-sm font-semibold rounded-xl min-h-[40px]"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate Member Account' : 'Reactivate Member Account'}
        message={
          toggleTarget?.isActive
            ? `Deactivating ${toggleTarget?.displayName} (${toggleTarget?.memberId}) immediately blocks login and revokes workspace access while preserving historical records.`
            : `Reactivating ${toggleTarget?.displayName} (${toggleTarget?.memberId}) restores workspace access.`
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Reactivate'}
        destructive={Boolean(toggleTarget?.isActive)}
        busy={toggling}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
