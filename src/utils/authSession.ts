import type { SupabaseConfigStatus } from '../lib/supabase';

export interface LoginSessionTokens {
  access_token: string;
  refresh_token: string;
}

export type EdgeLoginFailureCategory =
  | 'missing_env'
  | 'invalid_url'
  | 'cors_failure'
  | 'network_failure'
  | 'function_not_found'
  | 'execution_error'
  | 'invalid_credentials'
  | 'invalid_response'
  | 'session_error'
  | 'account_disabled'
  | 'profile_not_found'
  | 'unknown';

export interface EdgeLoginDiagnostic {
  category: EdgeLoginFailureCategory;
  userMessage: string;
  functionName: 'qentavo-login-';
  endpoint?: string;
  origin?: string;
  status?: number;
  errorName?: string;
  detail?: string;
  responseKeys?: string[];
}

/**
 * Extracts Supabase access and refresh tokens from either:
 * - Direct { access_token, refresh_token }
 * - Nested { session: { access_token, refresh_token } }
 */
export function extractLoginSessionTokens(payload: unknown): LoginSessionTokens | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const nested =
    record.session && typeof record.session === 'object'
      ? (record.session as Record<string, unknown>)
      : null;

  const accessToken =
    typeof record.access_token === 'string' && record.access_token.trim().length > 0
      ? record.access_token.trim()
      : nested && typeof nested.access_token === 'string' && nested.access_token.trim().length > 0
      ? nested.access_token.trim()
      : '';

  const refreshToken =
    typeof record.refresh_token === 'string' && record.refresh_token.trim().length > 0
      ? record.refresh_token.trim()
      : nested && typeof nested.refresh_token === 'string' && nested.refresh_token.trim().length > 0
      ? nested.refresh_token.trim()
      : '';

  if (!accessToken || !refreshToken) return null;
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
  };
}

export function extractSafeResponseKeys(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const obj = payload as Record<string, unknown>;
  const keys = Object.keys(obj).slice(0, 12);
  if (obj.session && typeof obj.session === 'object' && !Array.isArray(obj.session)) {
    for (const nestedKey of Object.keys(obj.session as Record<string, unknown>).slice(0, 8)) {
      keys.push(`session.${nestedKey}`);
    }
  }
  return keys;
}

function readMessageFromPayload(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const obj = payload as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
  if (typeof obj.msg === 'string' && obj.msg.trim()) return obj.msg.trim();
  return '';
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/sb_(publishable|secret)_[A-Za-z0-9_-]+/gi, 'sb_$1_[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]');
}

export async function probeSupabaseReachability(
  supabaseUrl: string,
  anonKey: string,
  timeoutMs = 3500
): Promise<boolean> {
  if (!supabaseUrl || !anonKey) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
      },
      cache: 'no-store',
      signal: controller.signal,
    });
    return response.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function diagnoseEdgeLoginError(params: {
  error: unknown;
  status?: number;
  responsePayload?: unknown;
  endpoint?: string;
  origin?: string;
  configStatus?: SupabaseConfigStatus;
  corsProbeReachable?: boolean | null;
  navigatorOnline?: boolean;
}): EdgeLoginDiagnostic {
  const {
    error,
    status,
    responsePayload,
    endpoint,
    origin,
    configStatus,
    corsProbeReachable,
    navigatorOnline,
  } = params;

  const errorName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name: unknown }).name)
      : undefined;

  const contextMessage =
    error &&
    typeof error === 'object' &&
    'context' in error &&
    (error as { context?: unknown }).context instanceof Error
      ? (error as { context: Error }).context.message
      : '';

  const payloadMessage = readMessageFromPayload(responsePayload);
  const rawMessage =
    payloadMessage ||
    contextMessage ||
    (error instanceof Error ? error.message : String(error || ''));
  const sanitizedDetail = redactSensitiveText(rawMessage).slice(0, 240);
  const lower = `${rawMessage} ${contextMessage}`.toLowerCase();

  if (configStatus === 'missing_env') {
    return {
      category: 'missing_env',
      userMessage:
        'Missing Supabase environment variables (VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY).',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      errorName,
      detail: sanitizedDetail || 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.',
    };
  }

  if (
    configStatus === 'invalid_url' ||
    lower.includes('invalid url') ||
    lower.includes('failed to parse url') ||
    lower.includes('err_invalid_url')
  ) {
    return {
      category: 'invalid_url',
      userMessage: 'Invalid Edge Function URL configuration. Verify VITE_SUPABASE_URL.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail || 'Invalid URL.',
    };
  }

  if (
    status === 403 &&
    (lower.includes('disabled') || lower.includes('inactive') || lower.includes('banned'))
  ) {
    return {
      category: 'account_disabled',
      userMessage: 'Account access is disabled. Contact your QENTAVO coordinator.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (
    status === 403 &&
    (lower.includes('not allowed') || lower.includes('origin') || lower.includes('cors'))
  ) {
    const originSuffix = origin ? ` for origin "${origin}"` : '';
    return {
      category: 'cors_failure',
      userMessage: `CORS error: the qentavo-login- Edge Function blocked this request${originSuffix}. Add this origin to the Edge Function allowlist and redeploy.`,
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  const isFetchFailure =
    errorName === 'FunctionsFetchError' ||
    lower.includes('failed to send a request to the edge function') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed');

  if (isFetchFailure) {
    if (navigatorOnline === false || corsProbeReachable === false) {
      return {
        category: 'network_failure',
        userMessage:
          'Network failure: unable to reach Supabase over the network. Check your internet connection or firewall.',
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        status,
        errorName,
        detail: sanitizedDetail,
      };
    }

    if (corsProbeReachable === true) {
      const originSuffix = origin ? ` from origin "${origin}"` : '';
      return {
        category: 'cors_failure',
        userMessage: `CORS failure: Supabase is reachable, but the qentavo-login- Edge Function blocked the request${originSuffix}. Permit this origin in the Edge Function CORS allowlist and redeploy.`,
        functionName: 'qentavo-login-',
        endpoint,
        origin,
        status,
        errorName,
        detail: sanitizedDetail || 'Preflight or response rejected due to CORS origin policy.',
      };
    }

    return {
      category: 'network_failure',
      userMessage:
        'Network or CORS failure while calling the qentavo-login- Edge Function. Check connectivity and verify this browser origin is allowed.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (status === 404 || lower.includes('function not found') || lower.includes('not_found')) {
    return {
      category: 'function_not_found',
      userMessage:
        'Edge Function "qentavo-login-" was not found (HTTP 404). Verify the deployed function name and Supabase URL.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status: status ?? 404,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (status === 429) {
    return {
      category: 'execution_error',
      userMessage: 'Too many authentication attempts. Please wait a moment and try again.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (
    status === 400 ||
    status === 401 ||
    lower.includes('invalid username') ||
    lower.includes('invalid login') ||
    lower.includes('invalid credentials') ||
    lower.includes('wrong password')
  ) {
    return {
      category: 'invalid_credentials',
      userMessage: 'Invalid username or password.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (errorName === 'FunctionsRelayError' || (status !== undefined && status >= 500)) {
    return {
      category: 'execution_error',
      userMessage: status
        ? `Edge Function execution error (HTTP ${status}). Check qentavo-login- logs and secrets in Supabase.`
        : 'Supabase Edge Function relay error. Check qentavo-login- deployment status.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (lower.includes('inactive') || lower.includes('disabled') || lower.includes('banned')) {
    return {
      category: 'account_disabled',
      userMessage: 'Account access is disabled. Contact your QENTAVO coordinator.',
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  if (status !== undefined && status >= 400) {
    return {
      category: 'execution_error',
      userMessage: `Authentication Edge Function returned HTTP ${status}.`,
      functionName: 'qentavo-login-',
      endpoint,
      origin,
      status,
      errorName,
      detail: sanitizedDetail,
    };
  }

  return {
    category: 'unknown',
    userMessage: 'Authentication failed due to an unexpected error. Check console diagnostics.',
    functionName: 'qentavo-login-',
    endpoint,
    origin,
    status,
    errorName,
    detail: sanitizedDetail,
  };
}

export function resolveEdgeLoginErrorMessage(params: {
  error: unknown;
  status?: number;
  responsePayload?: unknown;
  endpoint?: string;
  origin?: string;
  configStatus?: SupabaseConfigStatus;
  corsProbeReachable?: boolean | null;
  navigatorOnline?: boolean;
}): string {
  return diagnoseEdgeLoginError(params).userMessage;
}

export function logSafeAuthDiagnostic(diagnostic: EdgeLoginDiagnostic): void {
  const safeRecord: Record<string, unknown> = {
    category: diagnostic.category,
    functionName: diagnostic.functionName,
  };
  if (diagnostic.endpoint) safeRecord.endpoint = diagnostic.endpoint;
  if (diagnostic.origin) safeRecord.origin = diagnostic.origin;
  if (diagnostic.status !== undefined) safeRecord.status = diagnostic.status;
  if (diagnostic.errorName) safeRecord.errorName = diagnostic.errorName;
  if (diagnostic.responseKeys && diagnostic.responseKeys.length > 0) {
    safeRecord.responseKeys = diagnostic.responseKeys;
  }
  if (diagnostic.detail) safeRecord.detail = redactSensitiveText(diagnostic.detail);
  console.error('[QENTAVO Auth]', safeRecord);
}
