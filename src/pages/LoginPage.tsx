import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';
import { validatePasswordStrength } from '../utils/validation';

export function LoginPage() {
  const {
    provisioned,
    supabaseReady,
    setupNotice,
    roster,
    login,
    checkProvisioningStatus,
    provisionInitialAccounts,
  } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(false);
  const [setupOpened, setSetupOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [provisioningSecret, setProvisioningSecret] = useState('');
  const [initPasswords, setInitPasswords] = useState<Record<string, string>>({});
  const [showInitPasswords, setShowInitPasswords] = useState(false);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Enter both your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedUser, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOpenSetupCheck() {
    setError(null);
    setCheckingSetup(true);
    try {
      const status = await checkProvisioningStatus();
      setSetupOpened(true);
      if (status.provisioned && !status.setupRequiredReason) {
        setError('Initial account provisioning has already been completed and locked.');
      }
    } finally {
      setCheckingSetup(false);
    }
  }

  async function handleProvisionSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!provisioningSecret.trim()) {
      setError('Enter the QENTAVO provisioning secret configured in Supabase Edge Function secrets.');
      return;
    }

    const passwordMap: Record<string, string> = {};
    for (const member of roster) {
      const val = initPasswords[member.accountId] || '';
      const errMsg = validatePasswordStrength(val);
      if (errMsg) {
        setError(`${member.username} (${member.accountId}): ${errMsg}`);
        return;
      }
      passwordMap[member.accountId] = val;
    }

    setSubmitting(true);
    try {
      await provisionInitialAccounts(provisioningSecret.trim(), passwordMap);
      setProvisioningSecret('');
      setInitPasswords({});
      setSetupOpened(false);
      setUsername('Atharv');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provisioning failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const showProvisionForm = setupOpened && !provisioned && roster.length > 0;

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col justify-between p-4 sm:p-8 relative overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(59,130,246,0.12),transparent)]"
      />

      <div className="relative max-w-5xl w-full mx-auto flex items-center justify-between gap-4 py-2">
        <BrandMark />
        <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-slate-400">
          Private Five-Member Workspace
        </span>
      </div>

      <main className="relative flex-1 flex items-center justify-center py-8 sm:py-12">
        {!supabaseReady ? (
          <div className="w-full max-w-lg q-surface rounded-2xl p-6 sm:p-8 space-y-4">
            <h1 className="font-display text-xl font-semibold text-white">
              Supabase Configuration Required
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Set <span className="font-mono-tabular text-blue-300">VITE_SUPABASE_URL</span> and{' '}
              <span className="font-mono-tabular text-blue-300">VITE_SUPABASE_ANON_KEY</span> in your
              environment configuration to connect this workspace to Supabase.
            </p>
          </div>
        ) : showProvisionForm ? (
          <div className="w-full max-w-xl q-surface rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-300">
                  <ShieldCheck className="w-4 h-4 text-blue-400" aria-hidden="true" />
                  <span>Initial Account Provisioning</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSetupOpened(false)}
                  className="text-xs text-slate-400 hover:text-white transition-colors"
                >
                  Back to Sign In
                </button>
              </div>
              <h1 className="font-display text-2xl font-semibold text-white">
                Set Initial Organisation Passwords
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Assign unique initial passwords (minimum 12 characters) for the five predefined
                QENTAVO accounts. Setup locks permanently once completed.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-950/35 border border-red-800/60 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleProvisionSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="prov-secret" className="block text-xs font-medium text-slate-300">
                  Provisioning Secret (QENTAVO_PROVISIONING_SECRET)
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="prov-secret"
                    type="password"
                    required
                    autoComplete="off"
                    placeholder="Enter server provisioning secret"
                    value={provisioningSecret}
                    onChange={(e) => setProvisioningSecret(e.target.value)}
                    className="q-input w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl min-h-[44px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">Predefined Accounts (5)</span>
                <button
                  type="button"
                  onClick={() => setShowInitPasswords((v) => !v)}
                  className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  {showInitPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hide Passwords</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Show Passwords</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3">
                {roster.map((member) => (
                  <div
                    key={member.accountId}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center p-3.5 rounded-xl q-subsurface"
                  >
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`prov-${member.accountId}`}
                        className="block text-sm font-medium text-white"
                      >
                        {member.username}
                      </label>
                      <span className="text-xs font-mono-tabular text-slate-400 whitespace-nowrap">
                        {member.accountId}
                      </span>
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        id={`prov-${member.accountId}`}
                        type={showInitPasswords ? 'text' : 'password'}
                        required
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Minimum 12 characters"
                        value={initPasswords[member.accountId] || ''}
                        onChange={(e) =>
                          setInitPasswords((prev) => ({
                            ...prev,
                            [member.accountId]: e.target.value,
                          }))
                        }
                        className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl min-h-[42px]"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="q-btn-primary w-full py-3 px-4 text-sm font-semibold rounded-xl disabled:opacity-50 min-h-[44px]"
              >
                {submitting ? 'Provisioning Accounts...' : 'Provision Five Accounts & Lock Setup'}
              </button>
            </form>
          </div>
        ) : (
          <div className="w-full max-w-md q-surface rounded-2xl p-6 sm:p-8 space-y-6 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/50 to-transparent"
            />

            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-blue-300/90">
                <Lock className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                <span>QENTAVO Organisation Command Centre</span>
              </div>
              <h1 className="font-display text-2xl sm:text-[28px] font-semibold text-white tracking-tight">
                Account Sign In
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Authenticate with your assigned QENTAVO username and password.
              </p>
            </div>

            {setupOpened && setupNotice && (
              <div
                role="status"
                className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-800/50 text-xs text-amber-200 leading-relaxed"
              >
                Unable to reach the provisioning Edge Function ({setupNotice}). Verify that SQL
                migrations and <span className="font-mono-tabular">qentavo-provision</span> are
                deployed on Supabase first.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-950/35 border border-red-800/60 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-username" className="block text-xs font-medium text-slate-300">
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="q-input w-full pl-3.5 pr-11 py-2.5 text-sm rounded-xl min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-400 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="q-btn-primary w-full py-3 px-4 text-sm font-semibold rounded-xl disabled:opacity-50 min-h-[44px]"
              >
                {submitting ? 'Verifying Credentials...' : 'Sign In to Command Centre'}
              </button>
            </form>

            <div className="space-y-2.5 pt-4 border-t border-slate-800/70">
              <p className="text-xs text-slate-500 leading-relaxed">
                Access is restricted to authorised QENTAVO personnel. Public registration is disabled.
              </p>
              <button
                type="button"
                disabled={checkingSetup}
                onClick={() => void handleOpenSetupCheck()}
                className="text-xs text-blue-300 hover:text-blue-200 underline underline-offset-4 disabled:opacity-50 transition-colors"
              >
                {checkingSetup ? 'Checking provisioning status...' : 'First-Time Account Provisioning'}
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="relative max-w-5xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 py-2 border-t border-slate-800/40">
        <span>QENTAVO Command Centre</span>
        <span className="font-mono-tabular">Authorised Personnel Only</span>
      </footer>
    </div>
  );
}
