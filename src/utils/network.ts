export interface ServiceErrorContext {
  error: unknown;
  status?: number;
  serverMessage?: string;
  endpoint?: string;
  origin?: string;
  resourceName: string;
  navigatorOnline?: boolean;
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err ?? '');
}

export function isJwtExpiredError(err: unknown, status?: number): boolean {
  if (status === 401) return true;
  const msg = extractErrorMessage(err).toLowerCase();
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code: unknown }).code).toLowerCase()
      : '';
  return (
    code === 'pgrst301' ||
    msg.includes('jwt expired') ||
    msg.includes('invalid jwt') ||
    msg.includes('token is expired') ||
    msg.includes('session expired')
  );
}

export function isTransientNetworkOrServerError(err: unknown, status?: number): boolean {
  if (status !== undefined && (status === 408 || status === 429 || status === 502 || status === 503 || status === 504)) {
    return true;
  }
  if (err && typeof err === 'object' && 'name' in err && (err as { name: unknown }).name === 'AbortError') {
    return true;
  }
  const msg = extractErrorMessage(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

export function diagnoseServiceRequestError(ctx: ServiceErrorContext): string {
  const { error, status, serverMessage, origin, resourceName, navigatorOnline } = ctx;
  const rawMessage = serverMessage || extractErrorMessage(error);
  const lower = rawMessage.toLowerCase();

  if (
    (error && typeof error === 'object' && 'name' in error && (error as { name: unknown }).name === 'AbortError') ||
    lower.includes('timed out')
  ) {
    return `Request to ${resourceName} timed out. Please verify connectivity and retry.`;
  }

  if (navigatorOnline === false) {
    return `You appear to be offline. Reconnect to reach ${resourceName}.`;
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  ) {
    const originNote = origin ? ` from "${origin}"` : '';
    return `Unable to reach ${resourceName}${originNote}. Verify your network connection and confirm the Supabase Edge Function is deployed with matching CORS headers.`;
  }

  const isMissingFunctionError =
    lower.includes('requested function was not found') ||
    lower.includes('function not found') ||
    /\bnot_found\b/.test(lower);

  if (status === 404 && (isMissingFunctionError || !serverMessage?.trim())) {
    return `Service "${resourceName}" returned HTTP 404 (not deployed or invalid endpoint).`;
  }

  if (status === 404 && serverMessage?.trim()) {
    return serverMessage.trim();
  }

  if (isMissingFunctionError) {
    return `Service "${resourceName}" returned HTTP 404 (not deployed or invalid endpoint).`;
  }

  if (status === 401 || isJwtExpiredError(error, status)) {
    return 'Authentication session expired. Please sign in again.';
  }

  if (serverMessage && serverMessage.trim().length > 0) {
    return serverMessage.trim();
  }

  if (status !== undefined && status >= 500) {
    return `Service error (HTTP ${status}) while contacting ${resourceName}.`;
  }

  return rawMessage || `Unexpected error contacting ${resourceName}.`;
}

export async function withTransientRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    shouldRetry?: (err: unknown, attempt: number) => boolean;
  } = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(50, options.baseDelayMs ?? 300);
  const shouldRetry =
    options.shouldRetry ??
    ((err: unknown) => isTransientNetworkOrServerError(err));

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}
