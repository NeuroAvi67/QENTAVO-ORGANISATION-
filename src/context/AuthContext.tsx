import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { qentavoApi, type ProvisioningStatusResponse } from '../services/api';
import { resolveInternalAuthAlias } from '../utils/authAlias';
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
    if (!supabase) {
      throw new Error('Supabase connection is not configured.');
    }

    const { alias } = resolveInternalAuthAlias(username);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: alias,
      password,
    });

    // Uniform message prevents username enumeration regardless of auth failure reason
    if (error || !data.user) {
      if (error?.message?.toLowerCase().includes('banned')) {
        throw new Error('Account access is disabled. Contact your QENTAVO coordinator.');
      }
      throw new Error('Invalid credentials.');
    }

    const profile = await qentavoApi.fetchProfileById(data.user.id);
    if (!profile) {
      await supabase.auth.signOut().catch(() => {});
      throw new Error('Invalid credentials.');
    }

    if (!profile.isActive) {
      await supabase.auth.signOut().catch(() => {});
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
