import { createClient } from 'npm:@supabase/supabase-js@2';
import { GoogleGenAI } from 'npm:@google/genai@^2.4.0';

type AssistantMode =
  | 'org_assistant'
  | 'task_assistant'
  | 'report_summariser'
  | 'productivity_assistant'
  | 'idea_assistant'
  | 'admin_insights';

const VALID_MODES: readonly AssistantMode[] = [
  'org_assistant',
  'task_assistant',
  'report_summariser',
  'productivity_assistant',
  'idea_assistant',
  'admin_insights',
];

const HOURLY_USER_LIMIT = 15;
const GEMINI_TIMEOUT_MS = 24_000;

const ALLOWED_EXACT_ORIGINS = new Set<string>([
  'https://neuroavi67.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

function isOriginAllowed(req: Request): boolean {
  const origin = (req.headers.get('origin') || '').trim();
  if (!origin) return true;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;

  const extraOrigins = (Deno.env.get('QENTAVO_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    (origin.startsWith('https://') && origin.endsWith('.run.app')) ||
    extraOrigins.includes(origin)
  );
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get('origin') || '').trim();
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };

  if (origin && isOriginAllowed(req)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

function jsonResponse(req: Request, status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function extractInteractionReply(interaction: {
  output_text?: unknown;
  outputs?: unknown;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.outputs)) {
    const parts = interaction.outputs
      .map((item) =>
        item && typeof item === 'object' && 'text' in item && typeof (item as { text?: unknown }).text === 'string'
          ? (item as { text: string }).text
          : ''
      )
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.join('\n').trim();
    }
  }
  return '';
}

Deno.serve(async (req: Request) => {
  // Handle CORS preflight before auth/payload inspection
  if (req.method === 'OPTIONS') {
    if (!isOriginAllowed(req)) {
      return new Response(JSON.stringify({ error: 'Origin is not permitted by CORS policy.' }), {
        status: 403,
        headers: {
          ...getCorsHeaders(req),
          'Content-Type': 'application/json',
        },
      });
    }
    return new Response(null, {
      status: 204,
      headers: getCorsHeaders(req),
    });
  }

  if (!isOriginAllowed(req)) {
    return jsonResponse(req, 403, { error: 'Origin is not permitted by CORS policy.' });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use POST.' });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse(req, 500, { error: 'Supabase environment configuration is incomplete.' });
    }

    const authHeader = req.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse(req, 401, { error: 'Authentication required to access Gemini AI.' });
    }
    const jwt = authHeader.slice(7).trim();
    if (!jwt) {
      return jsonResponse(req, 401, { error: 'Bearer token is missing.' });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userRes, error: authErr } = await adminClient.auth.getUser(jwt);
    if (authErr || !userRes.user) {
      return jsonResponse(req, 401, { error: 'Invalid or expired session.' });
    }

    const { data: profile, error: profErr } = await adminClient
      .from('profiles')
      .select('id, account_id, username, display_name, role, status')
      .eq('id', userRes.user.id)
      .single();

    if (profErr || !profile || profile.status !== 'active') {
      return jsonResponse(req, 403, { error: 'Account is inactive or unavailable.' });
    }

    let body: { mode?: unknown; prompt?: unknown };
    try {
      body = await req.json();
    } catch {
      return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
    }

    const mode = typeof body.mode === 'string' ? (body.mode as AssistantMode) : 'org_assistant';
    if (!VALID_MODES.includes(mode)) {
      return jsonResponse(req, 400, { error: 'Invalid AI assistant mode.' });
    }

    if (mode === 'admin_insights' && profile.role !== 'admin') {
      return jsonResponse(req, 403, {
        error: 'You do not have permission to access organisation-wide executive insights.',
      });
    }

    const promptText = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    if (promptText.length < 2) {
      return jsonResponse(req, 400, { error: 'Please enter a prompt of at least 2 characters.' });
    }

    if (!geminiApiKey) {
      return jsonResponse(req, 503, {
        error:
          'Gemini AI is unavailable because GEMINI_API_KEY is not configured in Supabase Edge Function Secrets.',
      });
    }

    // Enforce per-user rolling 1-hour rate limit for Free Tier preservation
    let recentCallsCount = 0;
    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count } = await adminClient
        .from('ai_rate_limits')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', profile.id)
        .gte('created_at', oneHourAgo);
      recentCallsCount = count ?? 0;
    } catch {
      recentCallsCount = 0;
    }

    if (recentCallsCount >= HOURLY_USER_LIMIT) {
      return jsonResponse(req, 429, {
        error: `Free-tier rate limit reached (${HOURLY_USER_LIMIT} AI requests per hour). Please retry later.`,
      });
    }

    // Use a user-scoped client so PostgreSQL RLS enforces exact authorised read boundaries
    const userScopedClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const [membersRes, tasksRes, projectsRes, reportsRes, ideasRes, announcementsRes, logsRes] =
      await Promise.all([
        userScopedClient
          .from('profiles')
          .select('id, account_id, display_name, status')
          .order('account_id', { ascending: true }),
        userScopedClient
          .from('tasks')
          .select('id, title, priority, status, progress, deadline, project_id, assigned_to')
          .eq('is_archived', false)
          .order('deadline', { ascending: true })
          .limit(40),
        userScopedClient
          .from('projects')
          .select('id, name, status, progress, start_date, deadline')
          .neq('status', 'archived')
          .limit(20),
        userScopedClient
          .from('daily_reports')
          .select('report_date, completed_work, challenges, next_day_plan, hours_worked, user_id')
          .order('report_date', { ascending: false })
          .limit(25),
        userScopedClient
          .from('ideas')
          .select('title, description, category, status, expected_benefit, submitted_by')
          .order('created_at', { ascending: false })
          .limit(20),
        userScopedClient
          .from('announcements')
          .select('title, content, priority, created_at')
          .order('created_at', { ascending: false })
          .limit(6),
        userScopedClient
          .from('activity_logs')
          .select('actor_id, action, entity_type, created_at')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

    const nameById = new Map(
      (membersRes.data || []).map((m) => [String(m.id), `${String(m.display_name)} (${String(m.account_id)})`])
    );

    const scopedContext = {
      requester: {
        accountId: profile.account_id,
        displayName: profile.display_name,
      },
      mode,
      members: (membersRes.data || []).map((m) => ({
        accountId: m.account_id,
        displayName: m.display_name,
        status: m.status,
      })),
      tasks: (tasksRes.data || []).map((t) => ({
        ...t,
        assignee: nameById.get(String(t.assigned_to)) || 'Member',
      })),
      projects: projectsRes.data || [],
      dailyReports: (reportsRes.data || []).map((r) => ({
        ...r,
        author: nameById.get(String(r.user_id)) || 'Member',
      })),
      ideas: (ideasRes.data || []).map((i) => ({
        ...i,
        author: nameById.get(String(i.submitted_by)) || 'Member',
      })),
      announcements: announcementsRes.data || [],
      recentActivities: (logsRes.data || []).map((l) => ({
        actor: nameById.get(String(l.actor_id)) || 'Member',
        action: l.action,
        entityType: l.entity_type,
        createdAt: l.created_at,
      })),
    };

    const modeDirectives: Record<AssistantMode, string> = {
      org_assistant:
        'Answer operational questions using only the authorised QENTAVO workspace records provided. Attribute accomplishments by member displayName when asked.',
      task_assistant:
        'Help break down, prioritize, and unblock the permitted tasks shown in the context based on deadlines and priorities.',
      report_summariser:
        'Summarise the permitted daily reports clearly into achievements, blockers, and upcoming objectives without inventing missing entries.',
      productivity_assistant:
        'Offer practical, time-boxed execution recommendations grounded in active deadlines, hours worked, and pending items.',
      idea_assistant:
        'Help evaluate innovation ideas, identify which proposals remain unimplemented/submitted, and outline pilot steps.',
      admin_insights:
        'Provide concise executive telemetry observations across projects, overdue tasks, blockers, and report coverage.',
    };

    const systemInstruction = [
      'You are QENTAVO Assistant inside a five-member private organisation dashboard.',
      'STRICT RULE: Never output internal role labels such as "Main Administrator" or "Member", and never output raw UUIDs.',
      'STRICT RULE: Only advise; never claim to execute database mutations or credential changes.',
      'Keep answers concise, structured, and grounded solely in the supplied context.',
      modeDirectives[mode],
    ].join(' ');

    await adminClient
      .from('ai_rate_limits')
      .insert({
        user_id: profile.id,
        mode,
      })
      .then(() => {}, () => {});

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interactionInput = `Authorised Workspace Context (JSON):\n${JSON.stringify(scopedContext)}\n\nUser Request:\n${promptText}`;
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), GEMINI_TIMEOUT_MS);
    });

    const invokeGeminiModel = async (model: string) =>
      await ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: interactionInput,
        store: false,
      });

    let interaction;
    try {
      interaction = await Promise.race([invokeGeminiModel('gemini-helium'), timeoutPromise]);
    } catch (primaryErr) {
      const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      if (primaryMsg.includes('404') || primaryMsg.includes('NOT_FOUND')) {
        interaction = await Promise.race([invokeGeminiModel('gemini-3.5-flash-lite'), timeoutPromise]);
      } else {
        throw primaryErr;
      }
    }

    const reply = extractInteractionReply(interaction);

    if (!reply) {
      return jsonResponse(req, 502, {
        error: 'Gemini returned an empty response. Please refine your prompt and try again.',
      });
    }

    return jsonResponse(req, 200, {
      reply,
      mode,
      remainingQuotaThisHour: Math.max(0, HOURLY_USER_LIMIT - (recentCallsCount + 1)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === 'GEMINI_TIMEOUT') {
      return jsonResponse(req, 504, {
        error: 'Gemini took too long to respond. Please retry with a shorter prompt.',
      });
    }
    if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
      return jsonResponse(req, 429, {
        error: 'Gemini free-tier quota is temporarily exhausted. Please try again later.',
      });
    }
    if (message.includes('401') || message.includes('403') || message.includes('API_KEY_INVALID')) {
      return jsonResponse(req, 503, {
        error: 'Gemini API key authentication failed. Verify GEMINI_API_KEY in Supabase Edge Function Secrets.',
      });
    }
    if (message.includes('404') || message.includes('NOT_FOUND')) {
      return jsonResponse(req, 502, {
        error: 'Configured Gemini model was not found for the active API key.',
      });
    }
    return jsonResponse(req, 503, {
      error: 'Gemini service is temporarily unavailable. Core dashboard features continue working normally.',
    });
  }
});
