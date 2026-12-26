import { useMemo, useState } from 'react';
import { Database, KeyRound, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import {
  ConfirmDialog,
  LoadingSkeleton,
  MemberMonogram,
  StatusIndicator,
} from '../components/UIPrimitives';
import { formatDisplayDate, getTodayIsoInTimezone } from '../utils/date';
import { downloadTextFile } from '../utils/export';
import { validatePasswordStrength } from '../utils/validation';
import type { MemberProfile } from '../types/qentavo';

export function AdminControlCentrePage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [resetTarget, setResetTarget] = useState<MemberProfile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [statusTarget, setStatusTarget] = useState<MemberProfile | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});

  const members = snapshot?.members || [];
  const tasks = snapshot?.tasks || [];
  const reports = snapshot?.dailyReports || [];
  const ideas = snapshot?.ideas || [];
  const projects = snapshot?.projects || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';
  const todayIso = getTodayIsoInTimezone(timezone);

  const pendingReports = useMemo(
    () => reports.filter((r) => r.reviewStatus === 'submitted'),
    [reports]
  );
  const pendingIdeas = useMemo(
    () => ideas.filter((i) => i.status === 'submitted' || i.status === 'under_review'),
    [ideas]
  );
  const blockedTasks = useMemo(
    () => tasks.filter((t) => !t.isArchived && t.status === 'blocked'),
    [tasks]
  );

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  if (!isAdmin) {
    return (
      <div className="p-6 rounded-xl bg-[#0B1120] border border-slate-800 text-sm text-slate-300">
        Access to Control Centre is restricted.
      </div>
    );
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={6} />;

  async function handleConfirmStatusToggle() {
    if (!statusTarget) return;
    setBusyAction(true);
    try {
      const nextStatus = statusTarget.isActive ? 'disabled' : 'active';
      await qentavoApi.adminSetMemberStatus(statusTarget.uid, nextStatus);
      pushToast(
        'success',
        `${statusTarget.displayName} is now ${nextStatus === 'active' ? 'active' : 'disabled'}.`
      );
      setStatusTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePasswordResetSubmit() {
    if (!resetTarget) return;
    const validationErr = validatePasswordStrength(newPassword);
    if (validationErr) {
      pushToast('error', validationErr);
      return;
    }

    setBusyAction(true);
    try {
      await qentavoApi.adminResetPassword(resetTarget.uid, newPassword);
      pushToast('success', `Password updated for ${resetTarget.displayName}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleQuickReviewReport(reportId: string, authorUid: string) {
    if (!user?.uid) return;
    try {
      await qentavoApi.reviewReport(user.uid, reportId, authorUid, {
        adminFeedback: reviewDrafts[reportId] ?? 'Reviewed.',
        reviewStatus: 'reviewed',
      });
      pushToast('success', 'Daily report marked reviewed.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to mark report reviewed.');
    }
  }

  async function handleApproveIdea(ideaId: string) {
    if (!user?.uid) return;
    try {
      await qentavoApi.reviewIdea(user.uid, ideaId, {
        status: 'approved',
        adminNotes: 'Approved via Control Centre.',
      });
      pushToast('success', 'Idea approved.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to approve idea.');
    }
  }

  async function handleVerifiedExport() {
    setBusyAction(true);
    try {
      const bundle = await qentavoApi.adminExportVerifiedBackup();
      downloadTextFile(
        `qentavo-verified-backup-${todayIso}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json;charset=utf-8'
      );
      pushToast('success', 'Verified full backup exported.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-slate-400">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-200" aria-hidden="true" />
            <span>Central Governance &amp; Operational Controls</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-white">Control Centre</h2>
          <p className="text-sm text-slate-400">
            Manage all five accounts, security resets, review queues, blocked deliverables, and verified backups.
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleVerifiedExport()}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px] shrink-0"
        >
          <Database className="w-4 h-4" aria-hidden="true" />
          <span>Export Verified Backup</span>
        </button>
      </section>

      {/* Operational Health Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-1">
          <span className="text-xs text-slate-400">Active Accounts</span>
          <p className="text-2xl font-display font-semibold text-white tabular-nums">
            {members.filter((m) => m.isActive).length} / {members.length}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-1">
          <span className="text-xs text-slate-400">Reports Awaiting Review</span>
          <p className="text-2xl font-display font-semibold text-amber-400 tabular-nums">
            {pendingReports.length}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-1">
          <span className="text-xs text-slate-400">Ideas in Review Queue</span>
          <p className="text-2xl font-display font-semibold text-slate-100 tabular-nums">
            {pendingIdeas.length}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-1">
          <span className="text-xs text-slate-400">Blocked Deliverables</span>
          <p className="text-2xl font-display font-semibold text-red-400 tabular-nums">
            {blockedTasks.length}
          </p>
        </div>
      </section>

      {/* Five Accounts Credential & Access Directory */}
      <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">Predefined Account Controls</h3>
          <span className="text-xs font-mono-tabular text-slate-400">QNT-001 to QNT-005</span>
        </div>

        <div className="divide-y divide-slate-800/80">
          {members.map((member) => {
            const isSelf = member.uid === user?.uid;
            return (
              <div
                key={member.uid}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <MemberMonogram name={member.displayName} isActive={member.isActive} size="sm" />
                  <div>
                    <p className="text-sm font-medium text-white">
                      {member.displayName}{' '}
                      {isSelf && <span className="text-xs text-slate-400 font-normal">(You)</span>}
                    </p>
                    <p className="text-xs font-mono-tabular text-slate-400">
                      {member.memberId} · @{member.username}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusIndicator
                    tone={member.isActive ? 'success' : 'danger'}
                    label={member.isActive ? 'Active' : 'Disabled'}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(member);
                      setNewPassword('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#060911] border border-slate-700 rounded-lg hover:border-slate-500 min-h-[36px]"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset Password</span>
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => setStatusTarget(member)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[36px] ${
                        member.isActive
                          ? 'border-red-800/70 text-red-300 hover:bg-red-950/40'
                          : 'border-emerald-800/70 text-emerald-300 hover:bg-emerald-950/40'
                      }`}
                    >
                      {member.isActive ? 'Disable Access' : 'Restore Access'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pending Reports & Ideas Queues */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <h3 className="text-base font-semibold text-white">Daily Reports Pending Review</h3>
          {pendingReports.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">All submitted daily reports are reviewed.</p>
          ) : (
            <div className="space-y-3">
              {pendingReports.slice(0, 6).map((rpt) => {
                const author = memberMap.get(rpt.authorUid);
                return (
                  <div
                    key={rpt.id}
                    className="p-3.5 rounded-lg bg-[#060911] border border-slate-800/80 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400">
                      <span className="text-white font-medium">
                        {author?.displayName || rpt.memberId} ({rpt.memberId})
                      </span>
                      <span>{formatDisplayDate(rpt.date, dateFormat)}</span>
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">{rpt.completedWork}</p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label={`Review feedback for ${rpt.id}`}
                        placeholder="Quick review note..."
                        value={reviewDrafts[rpt.id] ?? ''}
                        onChange={(e) =>
                          setReviewDrafts((prev) => ({ ...prev, [rpt.id]: e.target.value }))
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs bg-[#0B1120] border border-slate-700 rounded text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleQuickReviewReport(rpt.id, rpt.authorUid)}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-200 text-slate-950 rounded hover:bg-white shrink-0"
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <h3 className="text-base font-semibold text-white">
            Ideas &amp; Active Projects Overview ({projects.filter((p) => p.status === 'active').length} active)
          </h3>
          {pendingIdeas.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No proposals awaiting evaluation.</p>
          ) : (
            <div className="space-y-3">
              {pendingIdeas.slice(0, 6).map((idea) => {
                const author = memberMap.get(idea.submittedBy);
                return (
                  <div
                    key={idea.id}
                    className="p-3.5 rounded-lg bg-[#060911] border border-slate-800/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white truncate">{idea.title}</span>
                      <button
                        type="button"
                        onClick={() => void handleApproveIdea(idea.id)}
                        className="px-3 py-1 text-xs font-medium bg-emerald-500/20 border border-emerald-700/70 text-emerald-300 rounded hover:bg-emerald-500/30 shrink-0"
                      >
                        Approve
                      </button>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2">{idea.description}</p>
                    <p className="text-[11px] font-mono-tabular text-slate-500">
                      Submitted by {author?.displayName || idea.submittedBy}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {blockedTasks.length > 0 && (
        <section className="p-5 rounded-xl bg-[#0B1120] border border-red-900/60 space-y-3">
          <div className="flex items-center gap-2 text-red-300">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <h3 className="text-base font-semibold">Blocked Tasks Requiring Attention</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {blockedTasks.map((t) => {
              const assignee = memberMap.get(t.assignedTo);
              return (
                <div
                  key={t.id}
                  className="p-3.5 rounded-lg bg-[#060911] border border-slate-800 text-xs space-y-1"
                >
                  <p className="font-semibold text-white">{t.title}</p>
                  <p className="text-slate-400">
                    Assigned to {assignee?.displayName || t.assignedTo} · Due{' '}
                    {formatDisplayDate(t.deadline, dateFormat)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cc-reset-title"
        >
          <div className="w-full max-w-md bg-[#0B1120] border border-slate-700 rounded-xl p-6 space-y-4">
            <h3 id="cc-reset-title" className="text-lg font-semibold text-white">
              Reset Password for {resetTarget.displayName} ({resetTarget.memberId})
            </h3>
            <p className="text-xs text-slate-400">
              Changes apply immediately via the server-authenticated Supabase Edge Function without
              requiring email confirmation.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="cc-new-pwd" className="block text-xs font-medium text-slate-300">
                New Password (minimum 12 characters)
              </label>
              <input
                id="cc-new-pwd"
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 text-sm text-slate-300 bg-slate-900 border border-slate-700 rounded-lg min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handlePasswordResetSubmit()}
                className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white min-h-[40px]"
              >
                {busyAction ? 'Updating...' : 'Apply Password Reset'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.isActive ? 'Disable Account Access' : 'Restore Account Access'}
        message={
          statusTarget?.isActive
            ? `Disable ${statusTarget?.displayName} (${statusTarget?.memberId})? Active sessions and Supabase Auth logins will be blocked while retaining historical records.`
            : `Restore login and workspace access for ${statusTarget?.displayName} (${statusTarget?.memberId})?`
        }
        confirmLabel={statusTarget?.isActive ? 'Disable Account' : 'Restore Account'}
        destructive={Boolean(statusTarget?.isActive)}
        busy={busyAction}
        onConfirm={() => void handleConfirmStatusToggle()}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
