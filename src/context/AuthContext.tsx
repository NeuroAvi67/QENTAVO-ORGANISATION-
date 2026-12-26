import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
  supabase,
  supabaseConfigStatus,
} from '../lib/supabase';
import { qentavoApi, type ProvisioningStatusResponse } from '../services/api';
import {
  diagnoseEdgeLoginError,
  extractLoginSessionTokens,
  extractSafeResponseKeys,
  logSafeAuthDiagnostic,
  probeSupabaseReachability,
} from '../utils/authSession';
import type { MemberProfile } from '../types/qentavo';

interface AuthContextValue {
  user: MemberProfile | null;
  authReady: boolean;
  supabaseReady: boolean;
  provisioned: boolean;
  setupNotice: string | null;
  roster: ProvisioningStatusResponse['accounts'];
  isAdmin: boolean;
  login: (username: string, password: string) => Promise<void>;
  checkProvisioningStatus: () => Promise<ProvisioningStatusResponse>;
  provisionInitialAccounts: (
    provisioningSecret: string,
    passwords: Record<string, string>
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MemberProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [provisioned, setProvisioned] = useState(true);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const [roster, setRoster] = useState<ProvisioningStatusResponse['accounts']>([]);

  const loadUserFromSession = useCallback(async (uid: string | undefined) => {
    if (!uid || !supabase) {
      setUser(null);
      return;
    }
    const profile = await qentavoApi.fetchProfileById(uid);
    if (!profile || !profile.isActive) {
      await supabase.auth.signOut().catch(() => {});
      setUser(null);
      return;
    }
    setUser(profile);
  }, []);

  const bootstrap = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthReady(true);
      return;
    }

    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.id) {
        await loadUserFromSession(data.session.user.id);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, [loadUserFromSession]);

  useEffect(() => {
    void bootstrap();
    if (!supabase) return;

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user?.id) {
        setUser(null);
      } else {
        void loadUserFromSession(session.user.id);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [bootstrap, loadUserFromSession]);

  const checkProvisioningStatus = useCallback(async () => {
    const provStatus = await qentavoApi.getProvisioningStatus();
    setProvisioned(provStatus.provisioned);
    setRoster(provStatus.accounts);
    setSetupNotice(provStatus.setupRequiredReason || null);
    return provStatus;
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const endpoint = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/qentavo-login-` : undefined;

    if (supabaseConfigStatus !== 'ok' || !supabase) {
      const diag = diagnoseEdgeLoginError({
        error: new Error(
          supabaseConfigStatus === 'invalid_url'
            ? 'Invalid VITE_SUPABASE_URL'
            : 'Missing Supabase env configuration'
        ),
        configStatus: supabaseConfigStatus,
        endpoint,
        origin,
      });
      logSafeAuthDiagnostic(diag);
      throw new Error(diag.userMessage);
    }

    try {
      new URL(endpoint || '');
    } catch (urlErr) {
      const diag = diagnoseEdgeLoginError({
        error: urlErr,
        configStatus: 'invalid_url',
        endpoint,
        origin,
      });
      logSafeAuthDiagnostic(diag);
      throw new Error(diag.userMessage);
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      throw new Error('Enter both your username and password.');
    }

    let invokeResult: { data: unknown; error: unknown; response?: Response };
    try {
      invokeResult = await supabase.functions.invoke('qentavo-login-', {
        method: 'POST',
        body: { username: trimmedUsername, password },
      });
    } catch (networkErr) {
      const navigatorOnline =
        typeof navigator !== 'undefined' ? navigator.onLine : undefined;
      const corsProbeReachable =
        navigatorOnline === false
          ? false
          : await probeSupabaseReachability(SUPABASE_URL, SUPABASE_ANON_KEY);
      const diag = diagnoseEdgeLoginError({
        error: networkErr,
        endpoint,
        origin,
        corsProbeReachable,
        navigatorOnline,
      });
      logSafeAuthDiagnostic(diag);
      throw new Error(diag.userMessage);
    }

    const { data, error, response: invokeResponse } = invokeResult;

    if (error) {
      let status: number | undefined;
      let responsePayload: unknown = null;

      const errorContext =
        typeof error === 'object' && error !== null && 'context' in error
          ? (error as { context?: unknown }).context
          : undefined;
      const candidateResp =
        errorContext &&
        typeof errorContext === 'object' &&
        'status' in errorContext &&
        typeof (errorContext as Response).json === 'function'
          ? (errorContext as Response)
          : invokeResponse;

      if (candidateResp) {
        status = candidateResp.status;
        try {
          responsePayload = await candidateResp.clone().json();
        } catch {
          try {
            const textBody = await candidateResp.clone().text();
            responsePayload = textBody ? { message: textBody } : null;
          } catch {
            responsePayload = null;
          }
        }
      }

      const errorName =
        typeof error === 'object' && error !== null && 'name' in error
          ? String((error as { name: unknown }).name)
          : '';
      const navigatorOnline =
        typeof navigator !== 'undefined' ? navigator.onLine : undefined;

      let corsProbeReachable: boolean | null = null;
      if (errorName === 'FunctionsFetchError') {
        corsProbeReachable =
          navigatorOnline === false
            ? false
            : await probeSupabaseReachability(SUPABASE_URL, SUPABASE_ANON_KEY);
      }

      const diag = diagnoseEdgeLoginError({
        error,
        status,
        responsePayload,
        endpoint,
        origin,
        corsProbeReachable,
        navigatorOnline,
      });
      logSafeAuthDiagnostic(diag);
      throw new Error(diag.userMessage);
    }

    const tokens = extractLoginSessionTokens(data);
    if (!tokens) {
      const responseKeys = extractSafeResponseKeys(data);
      const diag = {
        category: 'invalid_response' as const,
        userMessage:
          'Authentication returned an invalid response structure (missing session tokens).',
        functionName: 'qentavo-login-' as const,
        endpoint,
        origin,
        responseKeys,
        detail: `Expected access_token and refresh_token; received keys [${responseKeys.join(', ')}].`,
      };
      logSafeAuthDiagnostic(diag);
      throw new Error(diag.userMessage);
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });

    if (sessionError || !sessionData.user?.id) {
      await supabase.auth.signOut().catch(() => {});
      logSafeAuthDiagnostic({
        category: 'session_error',
        userMessage: 'Unable to establish an authenticated session. Please try again.',
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        detail: sessionError?.message || 'Missing authenticated user after setSession().',
      });
      throw new Error('Unable to establish an authenticated session. Please try again.');
    }

    let profile: MemberProfile | null = null;
    try {
      profile = await qentavoApi.fetchProfileById(sessionData.user.id);
    } catch (profileErr) {
      await supabase.auth.signOut().catch(() => {});
      logSafeAuthDiagnostic({
        category: 'profile_not_found',
        userMessage: 'Unable to load your account profile. Please try again.',
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        detail: profileErr instanceof Error ? profileErr.message : 'Profile query failed.',
      });
      throw new Error('Unable to load your account profile. Please try again.');
    }

    if (!profile) {
      await supabase.auth.signOut().catch(() => {});
      logSafeAuthDiagnostic({
        category: 'profile_not_found',
        userMessage: 'Account profile was not found. Contact your QENTAVO coordinator.',
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        detail: 'No matching profile row found for authenticated user.',
      });
      throw new Error('Account profile was not found. Contact your QENTAVO coordinator.');
    }

    if (!profile.isActive) {
      await supabase.auth.signOut().catch(() => {});
      logSafeAuthDiagnostic({
        category: 'account_disabled',
        userMessage: 'Account access is disabled. Contact your QENTAVO coordinator.',
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        detail: 'Member profile is marked inactive.',
      });
      throw new Error('Account access is disabled. Contact your QENTAVO coordinator.');
    }

    setUser(profile);
  }, []);

  const provisionInitialAccounts = useCallback(
    async (provisioningSecret: string, passwords: Record<string, string>) => {
      await qentavoApi.provisionAccounts(provisioningSecret, passwords);
      setProvisioned(true);
      setRoster([]);
      setSetupNotice(null);
    },
    []
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setUser(null);
  }, []);

  const refreshSession = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    await loadUserFromSession(data.session?.user?.id);
  }, [loadUserFromSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        supabaseReady: isSupabaseConfigured,
        provisioned,
        setupNotice,
        roster,
        isAdmin: user?.role === 'admin',
        login,
        checkProvisioningStatus,
        provisionInitialAccounts,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
