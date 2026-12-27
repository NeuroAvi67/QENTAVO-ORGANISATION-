import { createClient } from 'npm:@supabase/supabase-js@2';
import { getCorsHeaders, isOriginAllowed, jsonResponse } from '../_shared/cors.ts';

interface AccountSeed {
  accountId: 'QNT-001' | 'QNT-002' | 'QNT-003' | 'QNT-004' | 'QNT-005';
  username: 'Atharv' | 'Salom' | 'Pihu' | 'Ayaz' | 'Chitrarth';
  role: 'admin' | 'member';
  alias: string;
  responsibilities: string[];
}

const PREDEFINED_ROSTER: readonly AccountSeed[] = [
  {
    accountId: 'QNT-001',
    username: 'Atharv',
    role: 'admin',
    alias: 'atharv@qentavo.invalid',
    responsibilities: [
      'Organisation Strategy & Governance',
      'Task Allocation & Operational Oversight',
      'Access Control & Security Administration',
    ],
  },
  {
    accountId: 'QNT-002',
    username: 'Salom',
    role: 'member',
    alias: 'salom@qentavo.invalid',
    responsibilities: ['Core Product Execution', 'Project Delivery'],
  },
  {
    accountId: 'QNT-003',
    username: 'Pihu',
    role: 'member',
    alias: 'pihu@qentavo.invalid',
    responsibilities: ['Research & Documentation', 'Operations Coordination'],
  },
  {
    accountId: 'QNT-004',
    username: 'Ayaz',
    role: 'member',
    alias: 'ayaz@qentavo.invalid',
    responsibilities: ['Systems & Technical Implementation', 'Quality Verification'],
  },
  {
    accountId: 'QNT-005',
    username: 'Chitrarth',
    role: 'member',
    alias: 'chitrarth@qentavo.invalid',
    responsibilities: ['Growth Initiatives', 'Cross-Project Collaboration'],
  },
] as const;

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function validatePassword(pwd: unknown): string | null {
  if (typeof pwd !== 'string' || pwd.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (pwd.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  if (/^CHANGE_ME_/i.test(pwd)) {
    return 'Placeholder CHANGE_ME_ passwords are prohibited.';
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    if (!isOriginAllowed(req)) {
      return new Response('Origin not allowed', { status: 403, headers: getCorsHeaders(req) });
    }
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  if (!isOriginAllowed(req)) {
    return jsonResponse(req, 403, { error: 'Origin is not permitted by CORS policy.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const provisioningSecret = Deno.env.get('QENTAVO_PROVISIONING_SECRET');

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(req, 500, {
      error: 'Supabase Edge Function environment is incomplete.',
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check current provisioning state
  const { count, error: countErr } = await adminClient
    .from('profiles')
    .select('id', { count: 'exact', head: true });

  if (countErr) {
    return jsonResponse(req, 500, {
      error: 'Database schema is not initialised yet. Apply PostgreSQL migrations first.',
    });
  }

  const alreadyProvisioned = (count ?? 0) > 0;

  if (req.method === 'GET') {
    return jsonResponse(req, 200, {
      provisioned: alreadyProvisioned,
      // Never expose roles or email aliases
      accounts: alreadyProvisioned
        ? []
        : PREDEFINED_ROSTER.map((m) => ({ accountId: m.accountId, username: m.username })),
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  if (alreadyProvisioned) {
    return jsonResponse(req, 403, {
      error: 'Organisation accounts have already been provisioned. Setup is locked.',
    });
  }

  if (!provisioningSecret || provisioningSecret.length < 8) {
    return jsonResponse(req, 503, {
      error: 'QENTAVO_PROVISIONING_SECRET is not configured in Supabase Edge Function Secrets.',
    });
  }

  let body: { provisioningSecret?: unknown; passwords?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const suppliedSecret =
    req.headers.get('x-provisioning-secret') ||
    (typeof body.provisioningSecret === 'string' ? body.provisioningSecret : '');

  if (!suppliedSecret || !constantTimeEqual(suppliedSecret, provisioningSecret)) {
    return jsonResponse(req, 403, { error: 'Invalid provisioning secret.' });
  }

  if (!body.passwords || typeof body.passwords !== 'object') {
    return jsonResponse(req, 400, { error: 'Passwords for all five predefined accounts are required.' });
  }

  const seenPasswords = new Set<string>();
  for (const acc of PREDEFINED_ROSTER) {
    const pwd = body.passwords[acc.accountId];
    const errMsg = validatePassword(pwd);
    if (errMsg) {
      return jsonResponse(req, 400, { error: `${acc.username} (${acc.accountId}): ${errMsg}` });
    }
    const strPwd = pwd as string;
    if (seenPasswords.has(strPwd)) {
      return jsonResponse(req, 400, {
        error: 'Each predefined account must receive a unique password.',
      });
    }
    seenPasswords.add(strPwd);
  }

  const createdAuthIds: string[] = [];

  try {
    for (const acc of PREDEFINED_ROSTER) {
      const password = body.passwords[acc.accountId] as string;
      const { data: userData, error: authErr } = await adminClient.auth.admin.createUser({
        email: acc.alias,
        password,
        email_confirm: true,
        app_metadata: { account_id: acc.accountId, role: acc.role },
        user_metadata: { account_id: acc.accountId, username: acc.username },
      });

      if (authErr || !userData.user) {
        throw new Error(`Unable to provision auth identity for ${acc.accountId}.`);
      }
      createdAuthIds.push(userData.user.id);

      const { error: profileErr } = await adminClient.from('profiles').insert({
        id: userData.user.id,
        account_id: acc.accountId,
        username: acc.username,
        display_name: acc.username,
        role: acc.role,
        status: 'active',
        responsibilities: acc.responsibilities,
      });

      if (profileErr) {
        throw new Error(`Unable to persist profile for ${acc.accountId}.`);
      }
    }

    const atharvId = createdAuthIds[0];
    await adminClient.from('org_settings').upsert({ id: 1 }, { onConflict: 'id' });
    await adminClient.from('activity_logs').insert({
      actor_id: atharvId,
      action: 'ACCOUNTS_PROVISIONED',
      entity_type: 'organisation',
      entity_id: 'system',
      metadata: { account_count: PREDEFINED_ROSTER.length },
    });

    return jsonResponse(req, 201, { provisioned: true, count: PREDEFINED_ROSTER.length });
  } catch (err) {
    // Atomic rollback if any account step fails
    for (const uid of createdAuthIds) {
      await adminClient.auth.admin.deleteUser(uid).catch(() => {});
    }
    return jsonResponse(req, 400, {
      error: err instanceof Error ? err.message : 'Provisioning failed and was rolled back.',
    });
  }
});
