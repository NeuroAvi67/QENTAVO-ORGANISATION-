import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isValidSupabaseUrl, normalizeSupabaseUrl } from '../../src/lib/supabase';
import { PREDEFINED_ACCOUNTS, resolveInternalAuthAlias } from '../../src/utils/authAlias';
import {
  diagnoseEdgeLoginError,
  extractLoginSessionTokens,
  extractSafeResponseKeys,
  resolveEdgeLoginErrorMessage,
} from '../../src/utils/authSession';
import { formatDisplayDate, isValidIsoDate } from '../../src/utils/date';
import { buildContributionsCsv, buildSanitizedJsonExport, buildTasksCsv } from '../../src/utils/export';
import {
  computeDailyActivitySeries,
  computeMemberContributions,
  computeProjectProgress,
  generateWeeklyOrganisationReport,
} from '../../src/utils/metrics';
import {
  diagnoseServiceRequestError,
  isJwtExpiredError,
  isTransientNetworkOrServerError,
  withTransientRetry,
} from '../../src/utils/network';
import {
  validateDailyReportInput,
  validatePasswordStrength,
  validateProjectInput,
  validateTaskInput,
} from '../../src/utils/validation';
import type {
  DailyReportRecord,
  IdeaRecord,
  MemberProfile,
  ProjectRecord,
  TaskRecord,
  WorkspaceSnapshot,
} from '../../src/types/qentavo';

test('normalizeSupabaseUrl strips /rest/v1 suffix cleanly and preserves HTTPS origin', () => {
  assert.equal(
    normalizeSupabaseUrl('https://tizdwunijyagnfkydisz.supabase.co/rest/v1/'),
    'https://tizdwunijyagnfkydisz.supabase.co'
  );
  assert.equal(
    normalizeSupabaseUrl('https://tizdwunijyagnfkydisz.supabase.co/rest/v1'),
    'https://tizdwunijyagnfkydisz.supabase.co'
  );
  assert.equal(
    normalizeSupabaseUrl('https://tizdwunijyagnfkydisz.supabase.co/functions/v1/'),
    'https://tizdwunijyagnfkydisz.supabase.co'
  );
  assert.equal(
    normalizeSupabaseUrl('https://tizdwunijyagnfkydisz.supabase.co/'),
    'https://tizdwunijyagnfkydisz.supabase.co'
  );
  assert.equal(isValidSupabaseUrl('https://tizdwunijyagnfkydisz.supabase.co'), true);
  assert.equal(isValidSupabaseUrl('http://localhost:54321'), true);
  assert.equal(isValidSupabaseUrl('not-a-valid-url'), false);
});

test('predefined accounts map usernames deterministically to internal aliases', () => {
  assert.equal(PREDEFINED_ACCOUNTS.length, 5);
  assert.deepEqual(resolveInternalAuthAlias('  ATHARV '), {
    matched: true,
    alias: 'atharv@qentavo.invalid',
  });
  assert.deepEqual(resolveInternalAuthAlias('unknown_user'), {
    matched: false,
    alias: 'unauthorised.unknownuser@qentavo.invalid',
  });
});

test('password strength enforces 12-char minimum and rejects CHANGE_ME_ placeholders', () => {
  assert.ok(validatePasswordStrength('short123') !== null);
  assert.ok(validatePasswordStrength('ElevenChar1') !== null);
  assert.ok(validatePasswordStrength('CHANGE_ME_ATHARV') !== null);
  assert.equal(validatePasswordStrength('QentavoSecure#2026'), null);
});

test('validation rejects invalid task progress, dates, and non-member assignees', () => {
  const validUids = ['qnt-001', 'qnt-002', 'qnt-003', 'qnt-004', 'qnt-005'];
  const bad = validateTaskInput(
    {
      title: 'A',
      assignedTo: 'hacker-999',
      priority: 'high',
      status: 'in_progress',
      progress: 140,
      deadline: '2026-02-31',
    },
    validUids
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 3);

  const ok = validateTaskInput(
    {
      title: 'Deploy Supabase RLS',
      assignedTo: 'qnt-002',
      priority: 'high',
      status: 'in_progress',
      progress: 45,
      deadline: '2026-12-30',
    },
    validUids
  );
  assert.equal(ok.valid, true);
});

test('project and daily report validation enforce calendar integrity', () => {
  assert.equal(isValidIsoDate('2026-12-21'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(formatDisplayDate('2026-12-21', 'DD/MM/YYYY'), '21/12/2026');

  const badProject = validateProjectInput(
    {
      name: 'Core Launch',
      memberUids: ['qnt-001'],
      status: 'active',
      startDate: '2026-12-25',
      deadline: '2026-12-20',
    },
    ['qnt-001']
  );
  assert.equal(badProject.valid, false);

  const badReport = validateDailyReportInput({
    date: '2026-12-21',
    completedWork: 'ok',
    effortHours: 30,
  });
  assert.equal(badReport.valid, false);
});

test('metrics and weekly report identify missing report submissions instead of assuming zero', () => {
  const members: MemberProfile[] = [
    {
      uid: 'qnt-001',
      memberId: 'QNT-001',
      username: 'Atharv',
      displayName: 'Atharv',
      role: 'admin',
      status: 'active',
      responsibilities: ['Governance'],
      isActive: true,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      uid: 'qnt-002',
      memberId: 'QNT-002',
      username: 'Salom',
      displayName: 'Salom',
      role: 'member',
      status: 'active',
      responsibilities: ['Delivery'],
      isActive: true,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];

  const projects: ProjectRecord[] = [
    {
      id: 'prj_1',
      name: 'Command Centre',
      description: 'Core build',
      ownerUid: 'qnt-001',
      memberUids: ['qnt-001', 'qnt-002'],
      status: 'active',
      progress: 75,
      startDate: '2026-12-15',
      deadline: '2026-12-30',
      milestones: [
        { id: 'm1', title: 'Schema', dueDate: '2026-12-18', completed: true },
        { id: 'm2', title: 'Launch', dueDate: '2026-12-29', completed: false },
      ],
      notes: '',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    },
  ];

  const tasks: TaskRecord[] = [
    {
      id: 'tsk_1',
      title: 'Auth Endpoint',
      description: '',
      assignedTo: 'qnt-002',
      createdBy: 'qnt-001',
      priority: 'high',
      status: 'completed',
      progress: 100,
      projectId: 'prj_1',
      deadline: '2026-12-21',
      completionDate: '2026-12-21T10:00:00Z',
      isArchived: false,
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    },
  ];

  const reports: DailyReportRecord[] = [
    {
      id: 'rpt_1',
      memberId: 'QNT-002',
      authorUid: 'qnt-002',
      date: '2026-12-21',
      completedWork: 'Completed auth endpoint',
      effortHours: 6,
      challenges: '',
      ongoingWork: '',
      nextObjectives: 'Write RLS tests',
      ideas: '',
      reviewStatus: 'submitted',
      createdAt: '2026-12-21T11:00:00Z',
    },
  ];

  const ideas: IdeaRecord[] = [];
  assert.equal(computeProjectProgress(projects[0], tasks), 75);

  const contributions = computeMemberContributions(members, tasks, reports, projects, ideas);
  assert.equal(contributions[1].tasksCompleted, 1);
  assert.equal(contributions[1].totalHoursLogged, 6);

  const weekly = generateWeeklyOrganisationReport('2026-12-21', members, tasks, reports, projects, ideas);
  assert.equal(weekly.totalTasksCompletedThisWeek, 1);
  assert.equal(weekly.missingReportMembers.length, 1);
  assert.equal(weekly.missingReportMembers[0].uid, 'qnt-001');
});

test('CSV and JSON exports omit secrets and omit visible role labels', () => {
  const snapshot: WorkspaceSnapshot = {
    members: [
      {
        uid: 'qnt-001',
        memberId: 'QNT-001',
        username: 'Atharv',
        displayName: 'Atharv',
        role: 'admin',
        status: 'active',
        responsibilities: ['Lead'],
        isActive: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    tasks: [
      {
        id: 'tsk_1',
        title: 'Task, with comma',
        description: '',
        assignedTo: 'qnt-001',
        createdBy: 'qnt-001',
        priority: 'medium',
        status: 'not_started',
        progress: 0,
        projectId: '',
        deadline: '2026-12-28',
        isArchived: false,
        createdAt: '2026-12-21T00:00:00Z',
        updatedAt: '2026-12-21T00:00:00Z',
      },
    ],
    dailyReports: [],
    projects: [],
    announcements: [],
    ideas: [],
    activityLogs: [],
    notifications: [],
    settings: {
      orgName: 'QENTAVO',
      orgDescription: 'Command Centre',
      logoUrl: './logo.svg',
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD/MM/YYYY',
      notificationsEnabled: true,
      dailyReportReminderHour: 19,
      updatedAt: '2026-12-21T00:00:00Z',
    },
  };

  const taskCsv = buildTasksCsv(snapshot.tasks, snapshot.members, 'DD/MM/YYYY');
  assert.ok(taskCsv.includes('"Task, with comma"'));
  assert.ok(taskCsv.includes('28/12/2026'));

  const summaries = computeMemberContributions(snapshot.members, snapshot.tasks, [], [], []);
  const contribCsv = buildContributionsCsv(summaries);
  assert.equal(contribCsv.includes('Role'), false);
  assert.equal(contribCsv.includes('Main Administrator'), false);

  const bundle = buildSanitizedJsonExport(snapshot);
  assert.equal(bundle.counts.profiles, 1);
  assert.equal(bundle.counts.tasks, 1);
  assert.equal(bundle.json.includes('passwordHash'), false);
  assert.equal(bundle.json.includes('Main Administrator'), false);
  assert.equal(bundle.json.includes('"role"'), false);
});

test('Supabase SQL migrations enforce RLS, privilege escalation triggers, and all core tables', () => {
  const schemaSql = fs
    .readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612220001_qentavo_schema.sql'),
      'utf8'
    )
    .toLowerCase();
  const rlsSql = fs
    .readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612220002_qentavo_rls_and_realtime.sql'),
      'utf8'
    )
    .toLowerCase();

  for (const table of [
    'public.profiles',
    'public.projects',
    'public.tasks',
    'public.daily_reports',
    'public.announcements',
    'public.ideas',
    'public.activity_logs',
    'public.notifications',
    'public.org_settings',
    'public.ai_rate_limits',
  ]) {
    assert.ok(schemaSql.includes(`create table if not exists ${table}`), `Missing table ${table}`);
    assert.ok(rlsSql.includes(`alter table ${table} enable row level security`), `Missing RLS on ${table}`);
  }

  assert.ok(rlsSql.includes('qentavo_guard_profile_update'));
  assert.ok(rlsSql.includes('qentavo_guard_task_update'));
  assert.ok(rlsSql.includes('qentavo_guard_report_mutation'));
  assert.ok(rlsSql.includes('qentavo_guard_idea_mutation'));
  assert.equal(rlsSql.includes('create policy activity_logs_update'), false);
  assert.equal(rlsSql.includes('create policy activity_logs_delete'), false);
  assert.ok(rlsSql.includes('alter publication supabase_realtime add table'));

  const sharedReportsSql = fs
    .readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612260003_shared_daily_reports_rls.sql'),
      'utf8'
    )
    .toLowerCase();
  assert.ok(sharedReportsSql.includes('create policy daily_reports_select'));
  assert.ok(sharedReportsSql.includes('using (public.qentavo_is_active_member())'));
  assert.equal(sharedReportsSql.includes('user_id = auth.uid()'), false);
});

test('computeDailyActivitySeries combines daily reports and effort hours across all members', () => {
  const reports: DailyReportRecord[] = [
    {
      id: 'rpt_1',
      memberId: 'QNT-001',
      authorUid: 'qnt-001',
      date: '2026-12-26',
      completedWork: 'Reviewed sprint plan',
      effortHours: 4.5,
      challenges: '',
      ongoingWork: '',
      nextObjectives: '',
      ideas: '',
      reviewStatus: 'submitted',
      createdAt: '2026-12-26T10:00:00Z',
    },
    {
      id: 'rpt_2',
      memberId: 'QNT-002',
      authorUid: 'qnt-002',
      date: '2026-12-26T00:00:00Z',
      completedWork: 'Shipped report module',
      effortHours: 6,
      challenges: '',
      ongoingWork: '',
      nextObjectives: '',
      ideas: '',
      reviewStatus: 'submitted',
      createdAt: '2026-12-26T11:00:00Z',
    },
    {
      id: 'rpt_3',
      memberId: 'QNT-003',
      authorUid: 'qnt-003',
      date: '2026-12-26',
      completedWork: 'Updated UI polish',
      effortHours: 3.5,
      challenges: '',
      ongoingWork: '',
      nextObjectives: '',
      ideas: '',
      reviewStatus: 'reviewed',
      createdAt: '2026-12-26T12:00:00Z',
    },
  ];

  const series = computeDailyActivitySeries('2026-12-26', 7, [], reports);
  assert.equal(series.length, 7);
  const todayPoint = series[series.length - 1];
  assert.equal(todayPoint.date, '2026-12-26');
  assert.equal(todayPoint.reportsSubmitted, 3);
  assert.equal(todayPoint.reportingMembersCount, 3);
  assert.equal(todayPoint.totalEffortHours, 14);
});

test('extractLoginSessionTokens supports direct and nested session structures and rejects incomplete responses', () => {
  assert.deepEqual(
    extractLoginSessionTokens({
      access_token: '  jwt.access.token  ',
      refresh_token: ' refresh.token.value ',
    }),
    {
      access_token: 'jwt.access.token',
      refresh_token: 'refresh.token.value',
    }
  );

  assert.deepEqual(
    extractLoginSessionTokens({
      session: {
        access_token: 'nested.access',
        refresh_token: 'nested.refresh',
      },
      user: { id: 'qnt-001' },
    }),
    {
      access_token: 'nested.access',
      refresh_token: 'nested.refresh',
    }
  );

  assert.equal(extractLoginSessionTokens(null), null);
  assert.equal(extractLoginSessionTokens({ access_token: 'only-access' }), null);
  assert.equal(extractLoginSessionTokens({ session: { access_token: '', refresh_token: 'x' } }), null);
});

test('diagnoseEdgeLoginError distinguishes CORS, network, URL, 404, 5xx, env, and credential errors safely', () => {
  const missingEnv = diagnoseEdgeLoginError({
    error: new Error('Missing configuration'),
    configStatus: 'missing_env',
  });
  assert.equal(missingEnv.category, 'missing_env');

  const invalidUrl = diagnoseEdgeLoginError({
    error: new TypeError('Failed to parse URL'),
    configStatus: 'invalid_url',
  });
  assert.equal(invalidUrl.category, 'invalid_url');

  const corsViaProbe = diagnoseEdgeLoginError({
    error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
    origin: 'https://ais-dev-example.asia-northeast1.run.app',
    corsProbeReachable: true,
    navigatorOnline: true,
  });
  assert.equal(corsViaProbe.category, 'cors_failure');
  assert.match(corsViaProbe.userMessage, /CORS/i);
  assert.match(corsViaProbe.userMessage, /ais-dev-example/);

  const networkOffline = diagnoseEdgeLoginError({
    error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
    corsProbeReachable: false,
    navigatorOnline: false,
  });
  assert.equal(networkOffline.category, 'network_failure');
  assert.match(networkOffline.userMessage, /Network failure/i);

  const notFound = diagnoseEdgeLoginError({
    error: new Error('Edge Function returned a non-2xx status code'),
    status: 404,
    responsePayload: { error: 'Function not found' },
  });
  assert.equal(notFound.category, 'function_not_found');
  assert.match(notFound.userMessage, /404/);

  const relayErr = diagnoseEdgeLoginError({
    error: { name: 'FunctionsRelayError', message: 'Relay error' },
  });
  assert.equal(relayErr.category, 'execution_error');

  assert.equal(
    resolveEdgeLoginErrorMessage({
      error: new Error('Edge Function returned a non-2xx status code'),
      status: 401,
      responsePayload: { error: 'Invalid username or password.' },
    }),
    'Invalid username or password.'
  );

  const cors403 = diagnoseEdgeLoginError({
    error: new Error('Edge Function returned a non-2xx status code'),
    status: 403,
    origin: 'http://localhost:3000',
    responsePayload: { error: 'Request not allowed.' },
  });
  assert.equal(cors403.category, 'cors_failure');

  assert.equal(
    resolveEdgeLoginErrorMessage({
      error: new Error('Edge Function returned a non-2xx status code'),
      status: 403,
      responsePayload: { error: 'Account is disabled.' },
    }),
    'Account access is disabled. Contact your QENTAVO coordinator.'
  );

  const server500 = diagnoseEdgeLoginError({
    error: new Error('Internal failure'),
    status: 500,
    responsePayload: { error: 'Database timeout' },
  });
  assert.equal(server500.category, 'execution_error');
  assert.match(server500.userMessage, /HTTP 500/);

  assert.deepEqual(
    extractSafeResponseKeys({ ok: true, session: { user_id: '123' } }),
    ['ok', 'session', 'session.user_id']
  );
});

test('network helpers detect JWT expiry, transient errors, diagnose Failed to fetch, and bound retries', async () => {
  assert.equal(isJwtExpiredError({ message: 'JWT expired', code: 'PGRST301' }), true);
  assert.equal(isJwtExpiredError({ message: 'permission denied' }, 403), false);

  assert.equal(isTransientNetworkOrServerError(new TypeError('Failed to fetch')), true);
  assert.equal(isTransientNetworkOrServerError(new Error('HTTP 503'), 503), true);
  assert.equal(isTransientNetworkOrServerError(new Error('Bad Request'), 400), false);

  const corsOrNetworkMsg = diagnoseServiceRequestError({
    error: new TypeError('Failed to fetch'),
    origin: 'https://neuroavi67.github.io',
    resourceName: 'Edge Function "gemini-assistant"',
    navigatorOnline: true,
  });
  assert.match(corsOrNetworkMsg, /gemini-assistant/);
  assert.match(corsOrNetworkMsg, /CORS/i);

  const offlineMsg = diagnoseServiceRequestError({
    error: new TypeError('Failed to fetch'),
    resourceName: 'workspace tasks table',
    navigatorOnline: false,
  });
  assert.match(offlineMsg, /offline/i);

  let attempts = 0;
  const recovered = await withTransientRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new TypeError('Failed to fetch');
      }
      return 'ok';
    },
    { maxAttempts: 3, baseDelayMs: 1 }
  );
  assert.equal(recovered, 'ok');
  assert.equal(attempts, 3);

  let permAttempts = 0;
  await assert.rejects(
    () =>
      withTransientRetry(
        async () => {
          permAttempts += 1;
          throw new Error('Current password is incorrect.');
        },
        { maxAttempts: 3, baseDelayMs: 1 }
      ),
    /Current password is incorrect/
  );
  assert.equal(permAttempts, 1);
});

test('organisation-wide RLS migration grants member read access across shared tables without exposing notifications', () => {
  const orgVisibilitySql = fs
    .readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612260004_org_wide_visibility_rls.sql'),
      'utf8'
    )
    .toLowerCase();

  for (const policy of [
    'create policy projects_select on public.projects',
    'create policy tasks_select on public.tasks',
    'create policy ideas_select on public.ideas',
    'create policy activity_logs_select on public.activity_logs',
    'create policy daily_reports_select on public.daily_reports',
  ]) {
    assert.ok(orgVisibilitySql.includes(policy), `Missing policy ${policy}`);
  }

  const rlsSql = fs
    .readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/202612220002_qentavo_rls_and_realtime.sql'),
      'utf8'
    )
    .toLowerCase();
  assert.ok(rlsSql.includes('create policy notifications_select on public.notifications'));
  assert.ok(rlsSql.includes('recipient_id = auth.uid()'));
});

test('Edge Function CORS helper enforces strict allowlist and self-service password change uses native Supabase Auth', () => {
  const corsTs = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/_shared/cors.ts'),
    'utf8'
  );
  assert.equal(corsTs.includes("'*'"), false);
  assert.ok(corsTs.includes('isOriginAllowed'));

  const apiTs = fs.readFileSync(path.resolve(process.cwd(), 'src/services/api.ts'), 'utf8');
  const changePwdBlockStart = apiTs.indexOf('async changeOwnPassword');
  const changePwdBlock = apiTs.slice(changePwdBlockStart, changePwdBlockStart + 2500);
  assert.ok(changePwdBlock.includes('auth/v1/token?grant_type=password'));
  assert.ok(changePwdBlock.includes('client.auth.updateUser'));
  assert.equal(changePwdBlock.includes('qentavo-admin-ops'), false);
});

test('gemini-assistant Edge Function is self-contained with strict CORS headers and valid config.toml', () => {
  const gateway404 = diagnoseServiceRequestError({
    error: new Error('Requested function was not found'),
    status: 404,
    serverMessage: 'Requested function was not found',
    resourceName: 'Edge Function "gemini-assistant"',
  });
  assert.match(gateway404, /not deployed or invalid endpoint/i);

  const upstreamModel404 = diagnoseServiceRequestError({
    error: new Error('Gemini API request failed'),
    status: 404,
    serverMessage: 'Gemini API request failed: This model models/gemini-2.5-flash is no longer available.',
    resourceName: 'Edge Function "gemini-assistant"',
  });
  assert.match(upstreamModel404, /gemini-2\.5-flash/);

  const geminiFn = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/gemini-assistant/index.ts'),
    'utf8'
  );
  assert.equal(geminiFn.includes('../_shared/cors'), false);
  assert.equal(geminiFn.includes("'*'"), false);
  assert.ok(geminiFn.includes('https://neuroavi67.github.io'));
  assert.ok(geminiFn.includes('POST, OPTIONS'));
  assert.ok(geminiFn.includes('authorization, x-client-info, apikey, content-type'));
  assert.ok(geminiFn.includes("Deno.env.get('GEMINI_API_KEY')"));
  assert.ok(geminiFn.includes('status: 204'));
  assert.ok(geminiFn.includes('extractInteractionReply'));
  assert.ok(geminiFn.includes('gemini-helium'));
  assert.ok(geminiFn.includes('gemini-3.5-flash-lite'));

  const configToml = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/config.toml'),
    'utf8'
  );
  assert.ok(configToml.includes('project_id = "tizdwunijyagnfkydisz"'));
  assert.ok(configToml.includes('[functions.gemini-assistant]'));
  assert.ok(configToml.includes('verify_jwt = false'));
});
