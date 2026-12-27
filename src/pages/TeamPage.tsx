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
import { formatDisplayDate, formatDisplayDateTime, getTodayIsoInTimezone } from '../utils/date';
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
  const activityLogs = snapshot?.activityLogs || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';
  const todayIso = getTodayIsoInTimezone(timezone);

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
          <h2 className="font-display text-2xl font-semibold text-white">
            Organisation Directory &amp; Member Progress
          </h2>
          <p className="text-sm text-slate-400">
            Transparent cross-member progress across tasks, projects, daily reports, ideas, and recent activity.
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filteredMembers.map((member) => {
          const stats = summaryMap.get(member.uid);
          const isSelf = member.uid === user?.uid;

          const memberReports = reports.filter((r) => r.authorUid === member.uid);
          const latestReport = memberReports[0];
          const submittedToday = memberReports.some((r) => String(r.date).slice(0, 10) === todayIso);

          const memberActiveProjects = projects.filter(
            (p) =>
              p.status !== 'archived' &&
              (p.ownerUid === member.uid || p.memberUids.includes(member.uid))
          );

          const memberRecentLogs = activityLogs
            .filter((l) => l.actorUid === member.uid)
            .slice(0, 3);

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
                  <div className="flex flex-col items-end gap-1.5">
                    <StatusIndicator
                      tone={member.isActive ? 'success' : 'danger'}
                      label={member.isActive ? 'Active' : 'Deactivated'}
                    />
                    <StatusIndicator
                      tone={submittedToday ? 'info' : 'warning'}
                      label={submittedToday ? 'Reported Today' : 'No Report Today'}
                    />
                  </div>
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
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-3.5 border-t border-slate-800/70 text-center">
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Done</p>
                      <p className="text-sm font-mono-tabular font-semibold text-emerald-400">
                        {stats.tasksCompleted}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">In Prog</p>
                      <p className="text-sm font-mono-tabular font-semibold text-blue-300">
                        {stats.tasksInProgress}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Pending</p>
                      <p className="text-sm font-mono-tabular font-semibold text-amber-300">
                        {stats.tasksPending + stats.tasksBlocked}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Reports</p>
                      <p className="text-sm font-mono-tabular font-semibold text-white">
                        {stats.reportsSubmitted}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Hours</p>
                      <p className="text-sm font-mono-tabular font-semibold text-slate-200">
                        {stats.totalHoursLogged}
                      </p>
                    </div>
                    <div className="q-subsurface rounded-lg py-2 px-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Ideas</p>
                      <p className="text-sm font-mono-tabular font-semibold text-white">
                        {stats.ideasSubmitted}
                      </p>
                    </div>
                  </div>
                )}

                {/* Active Projects + Latest Report + Recent Activity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="q-subsurface rounded-xl p-3 space-y-1.5">
                    <p className="text-[10px] uppercase tracking-[0.08em] font-medium text-slate-400">
                      Projects &amp; Latest Report
                    </p>
                    {memberActiveProjects.length === 0 ? (
                      <p className="text-slate-500">No active projects linked.</p>
                    ) : (
                      <p className="text-slate-200 leading-relaxed">
                        {memberActiveProjects.map((p) => p.name).join(' · ')}
                      </p>
                    )}
                    {latestReport ? (
                      <p className="text-slate-400 line-clamp-2 pt-1 border-t border-slate-800/60">
                        <span className="font-mono-tabular text-blue-300/90">
                          {formatDisplayDate(latestReport.date, dateFormat)}:
                        </span>{' '}
                        {latestReport.completedWork}
                      </p>
                    ) : (
                      <p className="text-slate-500 pt-1 border-t border-slate-800/60">
                        No daily report submitted yet.
                      </p>
                    )}
                  </div>

                  <div className="q-subsurface rounded-xl p-3 space-y-1.5">
                    <p className="text-[10px] uppercase tracking-[0.08em] font-medium text-slate-400">
                      Recent Activity
                    </p>
                    {memberRecentLogs.length === 0 ? (
                      <p className="text-slate-500">No activity recorded yet.</p>
                    ) : (
                      <ul className="space-y-1">
                        {memberRecentLogs.map((log) => (
                          <li key={log.id} className="flex items-center justify-between gap-2 text-slate-300">
                            <span className="truncate font-mono-tabular text-[11px] text-blue-200/90">
                              {log.eventType.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                              {formatDisplayDateTime(log.timestamp, timezone, dateFormat)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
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
