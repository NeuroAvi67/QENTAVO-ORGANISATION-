export function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.get('origin') || '';
  if (!origin) return true;

  const allowedList = (Deno.env.get('QENTAVO_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return (
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    origin === 'https://neuroavi67.github.io' ||
    origin.endsWith('.github.io') ||
    origin.endsWith('.run.app') ||
    allowedList.includes(origin)
  );
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-provisioning-secret, x-requested-with',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };

  if (origin && isOriginAllowed(req)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

export function jsonResponse(
  req: Request,
  status: number,
  payload: unknown
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
