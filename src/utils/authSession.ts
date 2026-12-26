export interface LoginSessionTokens {
  access_token: string;
  refresh_token: string;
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

function readMessageFromPayload(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const obj = payload as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
  return '';
}

export function resolveEdgeLoginErrorMessage(params: {
  error: unknown;
  status?: number;
  responsePayload?: unknown;
}): string {
  const { error, status, responsePayload } = params;
  const errorName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';
  const rawMessage =
    readMessageFromPayload(responsePayload) ||
    (error instanceof Error ? error.message : String(error || ''));
  const lower = rawMessage.toLowerCase();

  if (
    errorName === 'FunctionsFetchError' ||
    lower.includes('failed to send a request to the edge function') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return 'Unable to reach the authentication service. Please check your connection and try again.';
  }

  if (errorName === 'FunctionsRelayError' || status === 404 || (status !== undefined && status >= 500)) {
    return 'Authentication service is temporarily unavailable. Please try again shortly.';
  }

  if (
    status === 403 &&
    (lower.includes('disabled') || lower.includes('inactive') || lower.includes('banned'))
  ) {
    return 'Account access is disabled. Contact your QENTAVO coordinator.';
  }

  if (status === 403 && (lower.includes('not allowed') || lower.includes('origin'))) {
    return 'Authentication request was declined by server origin policy.';
  }

  if (
    status === 401 ||
    status === 400 ||
    lower.includes('invalid username') ||
    lower.includes('invalid login') ||
    lower.includes('invalid credentials') ||
    lower.includes('wrong password')
  ) {
    return 'Invalid username or password.';
  }

  if (lower.includes('inactive') || lower.includes('disabled') || lower.includes('banned')) {
    return 'Account access is disabled. Contact your QENTAVO coordinator.';
  }

  return 'Unable to sign in right now. Please try again.';
}
