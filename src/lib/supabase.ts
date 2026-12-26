import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/\/(rest|functions)\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

export function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export type SupabaseConfigStatus = 'ok' | 'missing_env' | 'invalid_url';

const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
const rawUrl = metaEnv?.VITE_SUPABASE_URL;
const rawAnonKey = metaEnv?.VITE_SUPABASE_ANON_KEY;

export const SUPABASE_URL = normalizeSupabaseUrl(rawUrl);
export const SUPABASE_ANON_KEY = (rawAnonKey || '').trim();

export const supabaseConfigStatus: SupabaseConfigStatus =
  !SUPABASE_URL || !SUPABASE_ANON_KEY
    ? 'missing_env'
    : isValidSupabaseUrl(SUPABASE_URL)
    ? 'ok'
    : 'invalid_url';

export const isSupabaseConfigured = supabaseConfigStatus === 'ok';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'qentavo.supabase.auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;
