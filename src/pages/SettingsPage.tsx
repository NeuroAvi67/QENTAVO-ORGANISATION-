import React, { useEffect, useState } from 'react';
import { Database, Download, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { LoadingSkeleton } from '../components/UIPrimitives';
import { getTodayIsoInTimezone } from '../utils/date';
import {
  buildContributionsCsv,
  buildSanitizedJsonExport,
  buildTasksCsv,
  downloadTextFile,
  exportWeeklyReportPdf,
} from '../utils/export';
import { computeMemberContributions, generateWeeklyOrganisationReport } from '../utils/metrics';
import { validatePasswordStrength } from '../utils/validation';
import type { DateFormatOption } from '../types/qentavo';

export function SettingsPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  // Password Change State
  const [targetUid, setTargetUid] = useState(user?.uid || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Organisation Settings State
  const [orgName, setOrgName] = useState('QENTAVO');
  const [orgDescription, setOrgDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('./logo.svg');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [dateFormat, setDateFormat] = useState<DateFormatOption>('DD/MM/YYYY');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [reminderHour, setReminderHour] = useState(19);
  const [savingOrg, setSavingOrg] = useState(false);
  const [exportingVerified, setExportingVerified] = useState(false);

  useEffect(() => {
    if (user?.uid && !targetUid) setTargetUid(user.uid);
  }, [user?.uid, targetUid]);

  useEffect(() => {
    if (snapshot?.settings) {
      setOrgName(snapshot.settings.orgName);
      setOrgDescription(snapshot.settings.orgDescription);
      setLogoUrl(snapshot.settings.logoUrl);
      setTimezone(snapshot.settings.timezone);
      setDateFormat(snapshot.settings.dateFormat);
      setNotificationsEnabled(snapshot.settings.notificationsEnabled);
      setReminderHour(snapshot.settings.dailyReportReminderHour);
    }
  }, [snapshot?.settings]);

  const isSelfPasswordChange = !isAdmin || !targetUid || targetUid === user?.uid;

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validatePasswordStrength(newPassword);
    if (err) {
      pushToast('error', err);
      return;
    }

    setSavingPwd(true);
    try {
      if (isSelfPasswordChange) {
        await qentavoApi.changeOwnPassword(currentPassword, newPassword);
      } else {
        await qentavoApi.adminResetPassword(targetUid, newPassword);
      }
      setCurrentPassword('');
      setNewPassword('');
      pushToast('success', 'Password updated securely.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPwd(false);
    }
  }

  async function handleOrgSettingsSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSavingOrg(true);
    try {
      await qentavoApi.updateSettings(user.uid, {
        orgName,
        orgDescription,
        logoUrl,
        timezone,
        dateFormat,
        notificationsEnabled,
        dailyReportReminderHour: reminderHour,
      });
      pushToast('success', 'Organisation settings saved.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update settings.');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleServerVerifiedBackup() {
    setExportingVerified(true);
    try {
      const backup = await qentavoApi.adminExportVerifiedBackup();
      downloadTextFile(
        `qentavo-verified-backup-${getTodayIsoInTimezone(timezone)}.json`,
        JSON.stringify(backup, null, 2),
        'application/json;charset=utf-8'
      );
      pushToast('success', `Verified backup exported (${backup.exportedAt}).`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to export verified backup.');
    } finally {
      setExportingVerified(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={5} />;

  const members = snapshot?.members || [];

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-semibold text-white">Settings &amp; Security</h2>
        <p className="text-sm text-slate-400">
          Manage your account credentials{isAdmin ? ', organisation preferences, and verified data backups' : ''}.
        </p>
      </div>

      {/* Password Management */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-slate-300" aria-hidden="true" />
          <h3 className="text-base font-semibold text-white">Credential Management</h3>
        </div>
        <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4 max-w-lg">
          {isAdmin && (
            <div className="space-y-1.5">
              <label htmlFor="pwd-target" className="block text-xs font-medium text-slate-300">
                Target Account
              </label>
              <select
                id="pwd-target"
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              >
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.memberId})
                  </option>
                ))}
              </select>
            </div>
          )}

          {isSelfPasswordChange && (
            <div className="space-y-1.5">
              <label htmlFor="pwd-current" className="block text-xs font-medium text-slate-300">
                Current Password
              </label>
              <input
                id="pwd-current"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="pwd-new" className="block text-xs font-medium text-slate-300">
              New Password (minimum 12 characters)
            </label>
            <input
              id="pwd-new"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
            />
          </div>

          <button
            type="submit"
            disabled={savingPwd}
            className="px-4 py-2.5 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px]"
          >
            {savingPwd ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>

      {/* Admin-Only Organisation Configuration */}
      {isAdmin && (
        <>
          <section className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
            <h3 className="text-base font-semibold text-white">Organisation Configuration</h3>
            <form onSubmit={(e) => void handleOrgSettingsSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="org-name" className="block text-xs font-medium text-slate-300">
                    Organisation Name
                  </label>
                  <input
                    id="org-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="org-logo" className="block text-xs font-medium text-slate-300">
                    Logo Path or URL
                  </label>
                  <input
                    id="org-logo"
                    type="text"
                    maxLength={300}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="org-desc" className="block text-xs font-medium text-slate-300">
                  Organisation Description
                </label>
                <textarea
                  id="org-desc"
                  rows={2}
                  maxLength={500}
                  value={orgDescription}
                  onChange={(e) => setOrgDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="org-tz" className="block text-xs font-medium text-slate-300">
                    Default Timezone
                  </label>
                  <select
                    id="org-tz"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                  >
                    <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">America/New_York</option>
                    <option value="Europe/London">Europe/London</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="org-df" className="block text-xs font-medium text-slate-300">
                    Date Format
                  </label>
                  <select
                    id="org-df"
                    value={dateFormat}
                    onChange={(e) => setDateFormat(e.target.value as DateFormatOption)}
                    className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="org-rem" className="block text-xs font-medium text-slate-300">
                    Report Reminder Hour (0-23)
                  </label>
                  <input
                    id="org-rem"
                    type="number"
                    min={0}
                    max={23}
                    value={reminderHour}
                    onChange={(e) => setReminderHour(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Enable automatic in-app notifications for assignments and reports</span>
              </label>

              <div>
                <button
                  type="submit"
                  disabled={savingOrg}
                  className="px-4 py-2.5 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px]"
                >
                  {savingOrg ? 'Saving...' : 'Save Organisation Settings'}
                </button>
              </div>
            </form>
          </section>

          {/* Data Export & Verified Backup */}
          {snapshot && (
            <section className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-5">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">Data Export &amp; Verified Backup</h3>
                <p className="text-xs text-slate-400">
                  Exports exclude all credentials and secret tokens. Use verified server backups for
                  Supabase Free Plan disaster recovery.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `qentavo-tasks-${getTodayIsoInTimezone(timezone)}.csv`,
                      buildTasksCsv(snapshot.tasks, snapshot.members, dateFormat),
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#060911] border border-slate-700 rounded-lg text-slate-200 hover:border-slate-500 min-h-[42px]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Export Task Records (CSV)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const summaries = computeMemberContributions(
                      snapshot.members,
                      snapshot.tasks,
                      snapshot.dailyReports,
                      snapshot.projects,
                      snapshot.ideas
                    );
                    downloadTextFile(
                      `qentavo-contributions-${getTodayIsoInTimezone(timezone)}.csv`,
                      buildContributionsCsv(summaries),
                      'text/csv;charset=utf-8'
                    );
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#060911] border border-slate-700 rounded-lg text-slate-200 hover:border-slate-500 min-h-[42px]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Export Member Contributions (CSV)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const report = generateWeeklyOrganisationReport(
                      getTodayIsoInTimezone(timezone),
                      snapshot.members,
                      snapshot.tasks,
                      snapshot.dailyReports,
                      snapshot.projects,
                      snapshot.ideas
                    );
                    exportWeeklyReportPdf(report, orgName, dateFormat);
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#060911] border border-slate-700 rounded-lg text-slate-200 hover:border-slate-500 min-h-[42px]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Export Weekly Report (PDF)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const bundle = buildSanitizedJsonExport(snapshot);
                    downloadTextFile(
                      `qentavo-snapshot-${getTodayIsoInTimezone(timezone)}.json`,
                      bundle.json,
                      'application/json;charset=utf-8'
                    );
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#060911] border border-slate-700 rounded-lg text-slate-200 hover:border-slate-500 min-h-[42px]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Export Workspace Snapshot (JSON)</span>
                </button>

                <button
                  type="button"
                  disabled={exportingVerified}
                  onClick={() => void handleServerVerifiedBackup()}
                  className="sm:col-span-2 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px] disabled:opacity-50"
                >
                  <Database className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {exportingVerified
                      ? 'Exporting Verified Backup...'
                      : 'Download Verified Server Backup Bundle (JSON)'}
                  </span>
                </button>
              </div>

              <div className="p-4 rounded-lg bg-[#060911] border border-slate-800/80 space-y-2 text-xs text-slate-300 leading-relaxed">
                <p className="font-semibold text-white">Supabase Free Plan Backup &amp; Restore Guide</p>
                <p>
                  Because automated daily backups are a paid Supabase tier feature, QENTAVO provides
                  reproducible version-controlled SQL migrations in{' '}
                  <span className="font-mono-tabular text-slate-200">supabase/migrations/</span> plus
                  one-click JSON backups. To restore on a fresh project, run the two SQL migration
                  files in Supabase SQL Editor, deploy the Edge Functions, re-run initial account
                  provisioning, and import project/task records via SQL or Supabase Table Editor.
                </p>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
