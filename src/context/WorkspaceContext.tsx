import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { qentavoApi } from '../services/api';
import { useAuth } from './AuthContext';
import type { RealtimeConnectionState, WorkspaceSnapshot } from '../types/qentavo';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface WorkspaceContextValue {
  snapshot: WorkspaceSnapshot | null;
  loading: boolean;
  error: string | null;
  isOffline: boolean;
  realtimeStatus: RealtimeConnectionState;
  lastSyncedAt: string | null;
  refresh: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], text: string) => void;
  dismissToast: (id: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const REALTIME_TABLES = [
  'tasks',
  'daily_reports',
  'projects',
  'announcements',
  'ideas',
  'activity_logs',
  'notifications',
  'profiles',
  'org_settings',
] as const;

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, refreshSession } = useAuth();
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionState>(
    navigator.onLine ? 'connecting' : 'offline'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refresh = useCallback(async () => {
    if (!user) {
      setSnapshot(null);
      return;
    }
    setLoading((prev) => (snapshot ? prev : true));
    setError(null);
    try {
      const data = await qentavoApi.getWorkspace();
      setSnapshot(data);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load workspace records.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [user, snapshot]);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void refresh();
      void refreshSession();
    }, 150);
  }, [refresh, refreshSession]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setRealtimeStatus('reconnecting');
      void refresh();
    };
    const handleOffline = () => {
      setIsOffline(true);
      setRealtimeStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refresh]);

  useEffect(() => {
    if (!authReady) return;

    if (!user || !supabase) {
      setSnapshot(null);
      if (channelRef.current && supabase) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      return;
    }

    void refresh();

    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    setRealtimeStatus(navigator.onLine ? 'connecting' : 'offline');

    const channel = supabase.channel(`qentavo-workspace-${user.uid}`);
    for (const table of REALTIME_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          scheduleRealtimeRefresh();
        }
      );
    }

    channel.subscribe((status) => {
      if (!navigator.onLine) {
        setRealtimeStatus('offline');
      } else if (status === 'SUBSCRIBED') {
        setRealtimeStatus('connected');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setRealtimeStatus('reconnecting');
      }
    });

    channelRef.current = channel;

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (channelRef.current && supabase) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [authReady, user?.uid]);

  return (
    <WorkspaceContext.Provider
      value={{
        snapshot,
        loading,
        error,
        isOffline,
        realtimeStatus,
        lastSyncedAt,
        refresh,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
