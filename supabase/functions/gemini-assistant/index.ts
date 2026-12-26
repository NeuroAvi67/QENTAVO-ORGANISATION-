import { createClient } from 'npm:@supabase/supabase-js@2';
import { GoogleGenAI } from 'npm:@google/genai@^2.4.0';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';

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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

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
    return jsonResponse(req, 400, { error: 'Invalid JSON request.' });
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
      error: 'Gemini AI is currently unavailable because GEMINI_API_KEY is not configured in Supabase Edge Function Secrets.',
    });
  }

  // Enforce per-user rolling 1-hour rate limit for Free Tier preservation
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentCalls } = await adminClient
    .from('ai_rate_limits')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', profile.id)
    .gte('created_at', oneHourAgo);

  if ((recentCalls ?? 0) >= HOURLY_USER_LIMIT) {
    return jsonResponse(req, 429, {
      error: `Free-tier rate limit reached (${HOURLY_USER_LIMIT} AI requests per hour). Please retry later.`,
    });
  }

  // Use a user-scoped client so PostgreSQL RLS guarantees we NEVER pass unauthorised records to Gemini
  const userScopedClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const [tasksRes, projectsRes, reportsRes, ideasRes, announcementsRes] = await Promise.all([
    userScopedClient
      .from('tasks')
      .select('id, title, priority, status, progress, deadline, project_id, assigned_to')
      .eq('is_archived', false)
      .order('deadline', { ascending: true })
      .limit(30),
    userScopedClient
      .from('projects')
      .select('id, name, status, progress, start_date, deadline')
      .neq('status', 'archived')
      .limit(15),
    userScopedClient
      .from('daily_reports')
      .select('report_date, completed_work, challenges, next_day_plan, hours_worked, user_id')
      .order('report_date', { ascending: false })
      .limit(15),
    userScopedClient
      .from('ideas')
      .select('title, description, category, status, expected_benefit')
      .order('created_at', { ascending: false })
      .limit(15),
    userScopedClient
      .from('announcements')
      .select('title, content, priority, created_at')
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  const scopedContext = {
    requester: {
      accountId: profile.account_id,
      displayName: profile.display_name,
    },
    mode,
    tasks: tasksRes.data || [],
    projects: projectsRes.data || [],
    dailyReports: reportsRes.data || [],
    ideas: ideasRes.data || [],
    announcements: announcementsRes.data || [],
  };

  const modeDirectives: Record<AssistantMode, string> = {
    org_assistant:
      'Answer operational questions using only the authorised QENTAVO workspace records provided. Never fabricate metrics.',
    task_assistant:
      'Help break down, prioritize, and unblock the permitted tasks shown in the context based on deadlines and priorities.',
    report_summariser:
      'Summarise the permitted daily reports clearly into achievements, blockers, and upcoming objectives without inventing missing entries.',
    productivity_assistant:
      'Offer practical, time-boxed execution recommendations grounded in the user\'s active deadlines, hours worked, and pending items.',
    idea_assistant:
      'Help refine the problem statement, proposed solution, and measurable benefit for workspace improvement ideas.',
    admin_insights:
      'Provide concise executive telemetry observations across projects, overdue tasks, blockers, and report coverage.',
  };

  const systemInstruction = [
    'You are QENTAVO Assistant inside a five-member private organisation dashboard.',
    'STRICT RULE: Never output internal role labels such as "Main Administrator" or "Member".',
    'STRICT RULE: Only advise; never claim to execute database mutations or credential changes.',
    'Keep answers concise, structured, and grounded solely in the supplied context.',
    modeDirectives[mode],
  ].join(' ');

  try {
    await adminClient.from('ai_rate_limits').insert({
      user_id: profile.id,
      mode,
    });

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Authorised Workspace Context (JSON):\n${JSON.stringify(scopedContext)}\n\nUser Request:\n${promptText}`,
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return jsonResponse(req, 502, {
        error: 'Gemini returned an empty response. Please refine your prompt and try again.',
      });
    }

    return jsonResponse(req, 200, {
      reply,
      mode,
      remainingQuotaThisHour: Math.max(0, HOURLY_USER_LIMIT - ((recentCalls ?? 0) + 1)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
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
    return jsonResponse(req, 503, {
      error: 'Gemini service is temporarily unavailable. Core dashboard features continue working normally.',
    });
  }
});
