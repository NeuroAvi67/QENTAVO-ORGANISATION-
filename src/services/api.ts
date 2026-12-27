import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../lib/supabase';
import type {
  ActivityLogRecord,
  AnnouncementPriority,
  AnnouncementRecord,
  AssistantMode,
  DailyReportRecord,
  IdeaRecord,
  IdeaStatus,
  MemberId,
  MemberProfile,
  NotificationRecord,
  NotificationType,
  OrgSettings,
  ProfileStatus,
  ProjectMilestone,
  ProjectRecord,
  ProjectStatus,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UserRole,
  WorkspaceSnapshot,
} from '../types/qentavo';
import {
  diagnoseServiceRequestError,
  isJwtExpiredError,
  isTransientNetworkOrServerError,
  withTransientRetry,
} from '../utils/network';
import { probeSupabaseReachability } from '../utils/authSession';
import { sanitizeText, validatePasswordStrength } from '../utils/validation';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase configuration is missing.');
  }
  return supabase;
}

function getSafeOrigin(): string | undefined {
  return typeof window !== 'undefined' && window.location ? window.location.origin : undefined;
}

function getNavigatorOnline(): boolean | undefined {
  return typeof navigator !== 'undefined' ? navigator.onLine : undefined;
}

async function getAccessToken(forceRefresh = false): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.auth.getSession();
  const currentSession = data.session;
  const expiresSoon =
    currentSession?.expires_at !== undefined &&
    currentSession.expires_at * 1000 < Date.now() + 45_000;

  if (!error && currentSession?.access_token && !forceRefresh && !expiresSoon) {
    return currentSession.access_token;
  }

  const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
  const nextToken = refreshed.session?.access_token;
  if (refreshErr || !nextToken) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  return nextToken;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

class EdgeHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'EdgeHttpError';
    this.status = status;
  }
}

async function callEdgeFunction<T>(
  name: string,
  method: 'GET' | 'POST',
  body?: unknown,
  extraHeaders: Record<string, string> = {},
  requireAuth = true,
  options: { timeoutMs?: number; retryOnTransient?: boolean } = {}
): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Supabase connection is not configured.');
  }

  const endpoint = `${SUPABASE_URL}/functions/v1/${name}`;
  const timeoutMs = options.timeoutMs ?? (name === 'gemini-assistant' ? 30_000 : 15_000);
  const maxAttempts = options.retryOnTransient ? 2 : 1;

  const executeAttempt = async (forceTokenRefresh: boolean): Promise<T> => {
    const headers: Record<string, string> = {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'x-client-info': 'qentavo-web',
      ...extraHeaders,
    };

    if (requireAuth) {
      const token = await getAccessToken(forceTokenRefresh);
      headers.Authorization = `Bearer ${token}`;
    } else {
      headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
    }

    let res: Response;
    try {
      res = await fetchWithTimeout(
        endpoint,
        {
          method,
          headers,
          body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
        },
        timeoutMs
      );
    } catch (err) {
      const online = getNavigatorOnline();
      const origin = getSafeOrigin();
      let diagnosed = diagnoseServiceRequestError({
        error: err,
        endpoint,
        origin,
        resourceName: `Edge Function "${name}"`,
        navigatorOnline: online,
      });

      if (online !== false && isTransientNetworkOrServerError(err)) {
        const supabaseReachable = await probeSupabaseReachability(SUPABASE_URL, SUPABASE_ANON_KEY);
        if (supabaseReachable === false) {
          diagnosed = `Network error: unable to reach Supabase at ${SUPABASE_URL}. Check internet connectivity or firewall settings.`;
        } else if (supabaseReachable === true) {
          const originNote = origin ? ` from "${origin}"` : '';
          diagnosed = `CORS or deployment error: Supabase is reachable, but Edge Function "${name}" failed preflight or did not respond${originNote}. Confirm "${name}" is deployed and permits this origin.`;
        }
        console.error('[QENTAVO Service]', {
          functionName: name,
          endpoint,
          origin,
          supabaseReachable,
          errorName: err instanceof Error ? err.name : typeof err,
        });
      }

      throw new Error(diagnosed);
    }

    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { error: text || `Edge Function error (${res.status})` };
    }

    if (!res.ok) {
      const parsedObj =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const baseErr =
        parsedObj && typeof parsedObj.error === 'string' ? parsedObj.error.trim() : '';
      const detailMsg =
        parsedObj && typeof parsedObj.details === 'string' ? parsedObj.details.trim() : '';
      const gatewayMsg =
        parsedObj && typeof parsedObj.message === 'string' ? parsedObj.message.trim() : '';
      const serverMsg =
        [baseErr, detailMsg].filter(Boolean).join(': ') || gatewayMsg || undefined;
      const diagnosed = diagnoseServiceRequestError({
        error: new Error(serverMsg || `HTTP ${res.status}`),
        status: res.status,
        serverMessage: serverMsg,
        endpoint,
        origin: getSafeOrigin(),
        resourceName: `Edge Function "${name}"`,
        navigatorOnline: getNavigatorOnline(),
      });
      console.error('[QENTAVO Service]', {
        functionName: name,
        endpoint,
        origin: getSafeOrigin(),
        status: res.status,
      });
      throw new EdgeHttpError(res.status, diagnosed);
    }

    return parsed as T;
  };

  let authRetried = false;
  return withTransientRetry(
    async () => {
      try {
        return await executeAttempt(authRetried);
      } catch (err) {
        if (requireAuth && !authRetried && err instanceof EdgeHttpError && err.status === 401) {
          authRetried = true;
          return await executeAttempt(true);
        }
        throw err;
      }
    },
    {
      maxAttempts,
      baseDelayMs: 450,
      shouldRetry: (err) => {
        if (err instanceof EdgeHttpError) {
          return isTransientNetworkOrServerError(err, err.status) && err.status !== 429;
        }
        return isTransientNetworkOrServerError(err);
      },
    }
  );
}

function mapProfile(row: Record<string, unknown>): MemberProfile {
  const status = (row.status as ProfileStatus) || 'active';
  return {
    uid: String(row.id),
    memberId: row.account_id as MemberId,
    username: String(row.username),
    displayName: String(row.display_name),
    role: (row.role as UserRole) || 'member',
    status,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    responsibilities: Array.isArray(row.responsibilities)
      ? (row.responsibilities as string[])
      : [],
    isActive: status === 'active',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTask(row: Record<string, unknown>): TaskRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description || ''),
    assignedTo: String(row.assigned_to),
    createdBy: String(row.created_by),
    priority: row.priority as TaskPriority,
    status: row.status as TaskStatus,
    progress: Number(row.progress) || 0,
    projectId: row.project_id ? String(row.project_id) : '',
    deadline: String(row.deadline),
    completionDate: row.completion_date ? String(row.completion_date) : undefined,
    isArchived: Boolean(row.is_archived),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    ownerUid: String(row.owner_id),
    memberUids: Array.isArray(row.member_ids) ? (row.member_ids as string[]) : [],
    status: row.status as ProjectStatus,
    progress: Number(row.progress) || 0,
    startDate: String(row.start_date),
    deadline: String(row.deadline),
    milestones: Array.isArray(row.milestones) ? (row.milestones as ProjectMilestone[]) : [],
    notes: String(row.notes || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapReport(row: Record<string, unknown>, accountByUid: Map<string, MemberId>): DailyReportRecord {
  const authorUid = String(row.user_id);
  return {
    id: String(row.id),
    memberId: accountByUid.get(authorUid) || 'QNT-001',
    authorUid,
    date: String(row.report_date),
    completedWork: String(row.completed_work),
    effortHours: row.hours_worked !== null && row.hours_worked !== undefined ? Number(row.hours_worked) : undefined,
    challenges: String(row.challenges || ''),
    ongoingWork: String(row.ongoing_work || ''),
    nextObjectives: String(row.next_day_plan || ''),
    ideas: String(row.ideas_notes || ''),
    relatedProjectId: row.related_project_id ? String(row.related_project_id) : undefined,
    relatedTaskId: row.related_task_id ? String(row.related_task_id) : undefined,
    adminFeedback: row.admin_feedback ? String(row.admin_feedback) : undefined,
    reviewStatus: row.review_status === 'reviewed' ? 'reviewed' : 'submitted',
    createdAt: String(row.created_at),
  };
}

function mapAnnouncement(row: Record<string, unknown>): AnnouncementRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.content),
    priority: (row.priority as AnnouncementPriority) || 'normal',
    createdBy: String(row.created_by),
    isPinned: Boolean(row.is_pinned),
    createdAt: String(row.created_at),
  };
}

function mapIdea(row: Record<string, unknown>): IdeaRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    problem: String(row.problem || ''),
    solution: String(row.solution || ''),
    expectedBenefit: String(row.expected_benefit || ''),
    relatedProjectId: row.related_project_id ? String(row.related_project_id) : undefined,
    submittedBy: String(row.submitted_by),
    status: (row.status as IdeaStatus) || 'submitted',
    category: row.category ? String(row.category) : undefined,
    adminNotes: row.admin_notes ? String(row.admin_notes) : undefined,
    createdAt: String(row.created_at),
  };
}

function mapLog(row: Record<string, unknown>): ActivityLogRecord {
  return {
    id: String(row.id),
    actorUid: String(row.actor_id || 'system'),
    eventType: String(row.action),
    resourceId: String(row.entity_id),
    resourceType: String(row.entity_type),
    timestamp: String(row.created_at),
    metadata:
      row.metadata && typeof row.metadata === 'object'
        ? (row.metadata as Record<string, string | number | boolean | null>)
        : {},
  };
}

function mapNotification(row: Record<string, unknown>): NotificationRecord {
  return {
    id: String(row.id),
    recipientUid: String(row.recipient_id),
    type: row.type as NotificationType,
    message: String(row.message),
    read: Boolean(row.read),
    relatedResourceId: row.related_resource_id ? String(row.related_resource_id) : undefined,
    createdAt: String(row.created_at),
  };
}

function mapSettings(row: Record<string, unknown> | null): OrgSettings {
  if (!row) {
    return {
      orgName: 'QENTAVO',
      orgDescription: 'Central digital workspace and operational command centre.',
      logoUrl: './logo.svg',
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD/MM/YYYY',
      notificationsEnabled: true,
      dailyReportReminderHour: 19,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    orgName: String(row.org_name || 'QENTAVO'),
    orgDescription: String(row.org_description || ''),
    logoUrl: String(row.logo_url || './logo.svg'),
    timezone: String(row.timezone || 'Asia/Kolkata'),
    dateFormat: (row.date_format as OrgSettings['dateFormat']) || 'DD/MM/YYYY',
    notificationsEnabled: Boolean(row.notifications_enabled),
    dailyReportReminderHour: Number(row.daily_report_reminder_hour ?? 19),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

async function logActivity(
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, string | number | boolean | null> = {}
): Promise<void> {
  try {
    const client = requireClient();
    const { error } = await client.from('activity_logs').insert({
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      metadata,
    });
    if (error) {
      console.warn('[QENTAVO Audit] Failed to record activity log:', error.message);
    }
  } catch (err) {
    console.warn(
      '[QENTAVO Audit] Failed to record activity log:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }
}

async function createNotification(
  recipientId: string,
  type: NotificationType,
  message: string,
  relatedResourceId?: string
): Promise<void> {
  const client = requireClient();
  await client.from('notifications').insert({
    recipient_id: recipientId,
    type,
    message,
    related_resource_id: relatedResourceId || null,
  });
}

export interface ProvisioningStatusResponse {
  provisioned: boolean;
  accounts: Array<{ accountId: MemberId; username: string }>;
  setupRequiredReason?: string;
}

export const qentavoApi = {
  async getProvisioningStatus(): Promise<ProvisioningStatusResponse> {
    try {
      return await callEdgeFunction<ProvisioningStatusResponse>(
        'qentavo-provision',
        'GET',
        undefined,
        {},
        false,
        { retryOnTransient: true, timeoutMs: 8000 }
      );
    } catch (err) {
      return {
        provisioned: true,
        accounts: [],
        setupRequiredReason: err instanceof Error ? err.message : 'Unable to reach provisioning endpoint.',
      };
    }
  },

  provisionAccounts(
    provisioningSecret: string,
    passwords: Record<string, string>
  ): Promise<{ provisioned: boolean; count: number }> {
    return callEdgeFunction(
      'qentavo-provision',
      'POST',
      { passwords },
      { 'x-provisioning-secret': provisioningSecret },
      false
    );
  },

  async fetchProfileById(uid: string): Promise<MemberProfile | null> {
    const client = requireClient();
    const { data, error } = await withTransientRetry(
      async () =>
        await client
          .from('profiles')
          .select('id, account_id, username, display_name, role, status, avatar_url, responsibilities, created_at, updated_at')
          .eq('id', uid)
          .maybeSingle(),
      { maxAttempts: 2 }
    );
    if (error || !data) return null;
    return mapProfile(data as Record<string, unknown>);
  },

  async getWorkspace(): Promise<WorkspaceSnapshot> {
    const client = requireClient();
    let refreshedOnce = false;

    const loadOnce = async (): Promise<WorkspaceSnapshot> => {
      const [
        profilesRes,
        projectsRes,
        tasksRes,
        reportsRes,
        announcementsRes,
        ideasRes,
        logsRes,
        notificationsRes,
        settingsRes,
      ] = await Promise.all([
        client
          .from('profiles')
          .select('id, account_id, username, display_name, role, status, avatar_url, responsibilities, created_at, updated_at')
          .order('account_id', { ascending: true }),
        client.from('projects').select('*').order('created_at', { ascending: false }),
        client.from('tasks').select('*').order('updated_at', { ascending: false }),
        client
          .from('daily_reports')
          .select('*')
          .order('report_date', { ascending: false })
          .order('created_at', { ascending: false }),
        client
          .from('announcements')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        client.from('ideas').select('*').order('created_at', { ascending: false }),
        client.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(200),
        client.from('notifications').select('*').order('created_at', { ascending: false }).limit(50),
        client.from('org_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      const queryChecks = [
        { name: 'profiles', error: profilesRes.error },
        { name: 'projects', error: projectsRes.error },
        { name: 'tasks', error: tasksRes.error },
        { name: 'daily_reports', error: reportsRes.error },
        { name: 'announcements', error: announcementsRes.error },
        { name: 'ideas', error: ideasRes.error },
        { name: 'activity_logs', error: logsRes.error },
        { name: 'notifications', error: notificationsRes.error },
        { name: 'org_settings', error: settingsRes.error },
      ];

      for (const check of queryChecks) {
        if (check.error) {
          if (!refreshedOnce && isJwtExpiredError(check.error)) {
            refreshedOnce = true;
            await getAccessToken(true);
            return loadOnce();
          }
          throw new Error(
            diagnoseServiceRequestError({
              error: check.error,
              resourceName: `workspace ${check.name} table`,
              origin: getSafeOrigin(),
              navigatorOnline: getNavigatorOnline(),
            })
          );
        }
      }

      const members = (profilesRes.data || []).map((r) => mapProfile(r as Record<string, unknown>));
      const accountByUid = new Map(members.map((m) => [m.uid, m.memberId]));

      return {
        members,
        projects: (projectsRes.data || []).map((r) => mapProject(r as Record<string, unknown>)),
        tasks: (tasksRes.data || []).map((r) => mapTask(r as Record<string, unknown>)),
        dailyReports: (reportsRes.data || []).map((r) =>
          mapReport(r as Record<string, unknown>, accountByUid)
        ),
        announcements: (announcementsRes.data || []).map((r) =>
          mapAnnouncement(r as Record<string, unknown>)
        ),
        ideas: (ideasRes.data || []).map((r) => mapIdea(r as Record<string, unknown>)),
        activityLogs: (logsRes.data || []).map((r) => mapLog(r as Record<string, unknown>)),
        notifications: (notificationsRes.data || []).map((r) =>
          mapNotification(r as Record<string, unknown>)
        ),
        settings: mapSettings((settingsRes.data as Record<string, unknown> | null) ?? null),
      };
    };

    return withTransientRetry(loadOnce, {
      maxAttempts: 3,
      baseDelayMs: 350,
    });
  },

  async changeOwnPassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    const client = requireClient();
    if (!currentPassword) {
      throw new Error('Current password is required.');
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new Error(strengthErr);
    }
    if (currentPassword === newPassword) {
      throw new Error('New password must be different from your current password.');
    }

    await getAccessToken();
    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData.user) {
      throw new Error('Authentication session expired. Please sign in again.');
    }

    const email = userData.user.email;
    if (!email) {
      throw new Error('Unable to verify account identity for password change.');
    }

    // Verify the current password directly against Supabase Auth without mutating the active storage session
    const verifyEndpoint = `${SUPABASE_URL}/auth/v1/token?grant_type=password`;
    let verifyRes: Response;
    try {
      verifyRes = await fetchWithTimeout(
        verifyEndpoint,
        {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, password: currentPassword }),
        },
        12_000
      );
    } catch (err) {
      throw new Error(
        diagnoseServiceRequestError({
          error: err,
          endpoint: verifyEndpoint,
          origin: getSafeOrigin(),
          resourceName: 'Supabase Authentication service',
          navigatorOnline: getNavigatorOnline(),
        })
      );
    }

    if (!verifyRes.ok) {
      if (verifyRes.status === 400 || verifyRes.status === 401) {
        throw new Error('Current password is incorrect.');
      }
      throw new Error(
        diagnoseServiceRequestError({
          error: new Error(`HTTP ${verifyRes.status}`),
          status: verifyRes.status,
          endpoint: verifyEndpoint,
          origin: getSafeOrigin(),
          resourceName: 'Supabase Authentication service',
          navigatorOnline: getNavigatorOnline(),
        })
      );
    }

    const { error: updateErr } = await client.auth.updateUser({ password: newPassword });
    if (updateErr) {
      throw new Error(
        diagnoseServiceRequestError({
          error: updateErr,
          resourceName: 'Supabase Authentication password update',
          origin: getSafeOrigin(),
          navigatorOnline: getNavigatorOnline(),
        })
      );
    }

    await logActivity(userData.user.id, 'PASSWORD_CHANGED', 'auth', userData.user.id, {
      method: 'self_service',
    });

    return { ok: true };
  },

  adminResetPassword(targetId: string, newPassword: string): Promise<{ ok: boolean }> {
    return callEdgeFunction('qentavo-admin-ops', 'POST', {
      action: 'reset_password',
      targetId,
      newPassword,
    });
  },

  adminSetMemberStatus(targetId: string, status: ProfileStatus): Promise<{ ok: boolean; status: ProfileStatus }> {
    return callEdgeFunction('qentavo-admin-ops', 'POST', {
      action: 'set_member_status',
      targetId,
      status,
    });
  },

  adminUpdateMemberProfile(
    targetId: string,
    patch: { displayName?: string; responsibilities?: string[] }
  ): Promise<{ profile: Record<string, unknown> }> {
    return callEdgeFunction('qentavo-admin-ops', 'POST', {
      action: 'update_member_profile',
      targetId,
      ...patch,
    });
  },

  adminExportVerifiedBackup(): Promise<{
    exportedAt: string;
    verified: boolean;
    counts: Record<string, number>;
    [key: string]: unknown;
  }> {
    return callEdgeFunction(
      'qentavo-admin-ops',
      'POST',
      { action: 'export_backup' },
      {},
      true,
      { retryOnTransient: true, timeoutMs: 25_000 }
    );
  },

  async askGeminiAssistant(
    mode: AssistantMode,
    prompt: string
  ): Promise<{ reply: string; mode: AssistantMode; remainingQuotaThisHour: number | null }> {
    const res = await callEdgeFunction<Record<string, unknown>>(
      'gemini-assistant',
      'POST',
      { mode, prompt },
      {},
      true,
      { timeoutMs: 30_000, retryOnTransient: false }
    );
    const replyCandidate =
      typeof res.reply === 'string'
        ? res.reply
        : typeof res.text === 'string'
        ? res.text
        : typeof res.response === 'string'
        ? res.response
        : typeof res.answer === 'string'
        ? res.answer
        : '';
    if (!replyCandidate.trim()) {
      throw new Error('Gemini Assistant returned an empty response.');
    }
    return {
      reply: replyCandidate,
      mode: typeof res.mode === 'string' ? (res.mode as AssistantMode) : mode,
      remainingQuotaThisHour:
        typeof res.remainingQuotaThisHour === 'number' && Number.isFinite(res.remainingQuotaThisHour)
          ? res.remainingQuotaThisHour
          : null,
    };
  },

  async createTask(
    actorUid: string,
    payload: {
      title: string;
      description: string;
      assignedTo: string;
      priority: TaskPriority;
      status: TaskStatus;
      progress: number;
      projectId: string;
      deadline: string;
    }
  ): Promise<TaskRecord> {
    const client = requireClient();
    const { data, error } = await client
      .from('tasks')
      .insert({
        title: sanitizeText(payload.title, 140),
        description: sanitizeText(payload.description, 2500),
        assigned_to: payload.assignedTo,
        created_by: actorUid,
        priority: payload.priority,
        status: payload.status,
        progress: payload.status === 'completed' ? 100 : Math.min(100, Math.max(0, payload.progress)),
        project_id: payload.projectId || null,
        deadline: payload.deadline,
        completion_date: payload.status === 'completed' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to create task.');

    await logActivity(actorUid, 'TASK_CREATED', String(data.id), 'task', {
      title: String(data.title),
      assigned_to: payload.assignedTo,
    });
    await createNotification(
      payload.assignedTo,
      'task_assigned',
      `New task assigned: "${String(data.title)}" (due ${payload.deadline}).`,
      String(data.id)
    ).catch(() => {});

    return mapTask(data as Record<string, unknown>);
  },

  async updateTask(
    actorUid: string,
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      assignedTo: string;
      priority: TaskPriority;
      status: TaskStatus;
      progress: number;
      projectId: string;
      deadline: string;
      isArchived: boolean;
    }>
  ): Promise<TaskRecord> {
    const client = requireClient();
    const dbPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) dbPatch.title = sanitizeText(patch.title, 140);
    if (patch.description !== undefined) dbPatch.description = sanitizeText(patch.description, 2500);
    if (patch.assignedTo !== undefined) dbPatch.assigned_to = patch.assignedTo;
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.progress !== undefined) {
      dbPatch.progress = Math.min(100, Math.max(0, Number(patch.progress) || 0));
    }
    if (patch.status === 'completed') {
      dbPatch.progress = 100;
      dbPatch.completion_date = new Date().toISOString();
    }
    if (patch.projectId !== undefined) dbPatch.project_id = patch.projectId || null;
    if (patch.deadline !== undefined) dbPatch.deadline = patch.deadline;
    if (patch.isArchived !== undefined) dbPatch.is_archived = patch.isArchived;

    const { data, error } = await client
      .from('tasks')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to update task.');
    await logActivity(actorUid, 'TASK_UPDATED', id, 'task', {
      status: String(data.status),
      progress: Number(data.progress),
    });
    return mapTask(data as Record<string, unknown>);
  },

  async deleteTask(actorUid: string, id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('tasks').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'TASK_DELETED', id, 'task', {});
  },

  async submitReport(
    actorUid: string,
    payload: {
      date: string;
      completedWork: string;
      effortHours?: number;
      challenges: string;
      ongoingWork: string;
      nextObjectives: string;
      ideas: string;
      relatedProjectId?: string;
      relatedTaskId?: string;
    }
  ): Promise<void> {
    const client = requireClient();
    const { data, error } = await client
      .from('daily_reports')
      .insert({
        user_id: actorUid,
        report_date: payload.date,
        completed_work: sanitizeText(payload.completedWork, 3000),
        hours_worked: payload.effortHours ?? null,
        challenges: sanitizeText(payload.challenges, 2000),
        ongoing_work: sanitizeText(payload.ongoingWork, 2000),
        next_day_plan: sanitizeText(payload.nextObjectives, 2000),
        ideas_notes: sanitizeText(payload.ideas, 2000),
        related_project_id: payload.relatedProjectId || null,
        related_task_id: payload.relatedTaskId || null,
      })
      .select('id')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to submit daily report.');
    await logActivity(actorUid, 'REPORT_SUBMITTED', String(data.id), 'daily_report', {
      report_date: payload.date,
    });
    await createNotification(
      actorUid,
      'report_confirmed',
      `Your daily work update for ${payload.date} was recorded.`,
      String(data.id)
    ).catch(() => {});
  },

  async reviewReport(
    actorUid: string,
    id: string,
    authorUid: string,
    patch: { adminFeedback: string; reviewStatus: 'submitted' | 'reviewed' }
  ): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('daily_reports')
      .update({
        admin_feedback: sanitizeText(patch.adminFeedback, 1500),
        review_status: patch.reviewStatus,
      })
      .eq('id', id);

    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'REPORT_REVIEWED', id, 'daily_report', {
      review_status: patch.reviewStatus,
    });
    if (authorUid !== actorUid) {
      await createNotification(
        authorUid,
        'admin_feedback',
        'Review notes have been added to your daily report.',
        id
      ).catch(() => {});
    }
  },

  async createProject(
    actorUid: string,
    payload: {
      name: string;
      description: string;
      memberUids: string[];
      status: ProjectStatus;
      startDate: string;
      deadline: string;
      milestones: ProjectMilestone[];
      notes: string;
    }
  ): Promise<ProjectRecord> {
    const client = requireClient();
    const { data, error } = await client
      .from('projects')
      .insert({
        name: sanitizeText(payload.name, 120),
        description: sanitizeText(payload.description, 3000),
        owner_id: actorUid,
        member_ids: payload.memberUids,
        status: payload.status,
        start_date: payload.startDate,
        deadline: payload.deadline,
        milestones: payload.milestones,
        notes: sanitizeText(payload.notes, 3000),
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to create project.');
    await logActivity(actorUid, 'PROJECT_CREATED', String(data.id), 'project', {
      name: String(data.name),
    });
    for (const memberId of payload.memberUids) {
      if (memberId !== actorUid) {
        await createNotification(
          memberId,
          'project_update',
          `You were added to project "${String(data.name)}".`,
          String(data.id)
        ).catch(() => {});
      }
    }
    return mapProject(data as Record<string, unknown>);
  },

  async updateProject(
    actorUid: string,
    id: string,
    patch: Partial<{
      name: string;
      description: string;
      memberUids: string[];
      status: ProjectStatus;
      startDate: string;
      deadline: string;
      milestones: ProjectMilestone[];
      notes: string;
    }>
  ): Promise<ProjectRecord> {
    const client = requireClient();
    const dbPatch: Record<string, unknown> = {};
    if (patch.name !== undefined) dbPatch.name = sanitizeText(patch.name, 120);
    if (patch.description !== undefined) dbPatch.description = sanitizeText(patch.description, 3000);
    if (patch.memberUids !== undefined) dbPatch.member_ids = patch.memberUids;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.startDate !== undefined) dbPatch.start_date = patch.startDate;
    if (patch.deadline !== undefined) dbPatch.deadline = patch.deadline;
    if (patch.milestones !== undefined) dbPatch.milestones = patch.milestones;
    if (patch.notes !== undefined) dbPatch.notes = sanitizeText(patch.notes, 3000);

    const { data, error } = await client
      .from('projects')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to update project.');
    await logActivity(actorUid, 'PROJECT_UPDATED', id, 'project', {
      name: String(data.name),
    });
    return mapProject(data as Record<string, unknown>);
  },

  async deleteProject(actorUid: string, id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('projects').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'PROJECT_DELETED', id, 'project', {});
  },

  async createAnnouncement(
    actorUid: string,
    memberUids: string[],
    payload: {
      title: string;
      description: string;
      priority: AnnouncementPriority;
      isPinned: boolean;
    }
  ): Promise<void> {
    const client = requireClient();
    const { data, error } = await client
      .from('announcements')
      .insert({
        title: sanitizeText(payload.title, 140),
        content: sanitizeText(payload.description, 4000),
        priority: payload.priority,
        is_pinned: payload.isPinned,
        created_by: actorUid,
      })
      .select('id, title')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to publish announcement.');
    await logActivity(actorUid, 'ANNOUNCEMENT_PUBLISHED', String(data.id), 'announcement', {
      priority: payload.priority,
    });
    for (const uid of memberUids) {
      if (uid !== actorUid) {
        await createNotification(
          uid,
          'announcement',
          `New announcement: "${String(data.title)}".`,
          String(data.id)
        ).catch(() => {});
      }
    }
  },

  async updateAnnouncement(
    actorUid: string,
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      priority: AnnouncementPriority;
      isPinned: boolean;
    }>
  ): Promise<void> {
    const client = requireClient();
    const dbPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) dbPatch.title = sanitizeText(patch.title, 140);
    if (patch.description !== undefined) dbPatch.content = sanitizeText(patch.description, 4000);
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.isPinned !== undefined) dbPatch.is_pinned = patch.isPinned;

    const { error } = await client.from('announcements').update(dbPatch).eq('id', id);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'ANNOUNCEMENT_UPDATED', id, 'announcement', {});
  },

  async deleteAnnouncement(actorUid: string, id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('announcements').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'ANNOUNCEMENT_DELETED', id, 'announcement', {});
  },

  async submitIdea(
    actorUid: string,
    payload: {
      title: string;
      description: string;
      problem: string;
      solution: string;
      expectedBenefit: string;
      relatedProjectId?: string;
    }
  ): Promise<void> {
    const client = requireClient();
    const { data, error } = await client
      .from('ideas')
      .insert({
        title: sanitizeText(payload.title, 140),
        description: sanitizeText(payload.description, 3000),
        problem: sanitizeText(payload.problem, 2000),
        solution: sanitizeText(payload.solution, 2000),
        expected_benefit: sanitizeText(payload.expectedBenefit, 1500),
        related_project_id: payload.relatedProjectId || null,
        submitted_by: actorUid,
      })
      .select('id, title')
      .single();

    if (error || !data) throw new Error(error?.message || 'Unable to submit idea.');
    await logActivity(actorUid, 'IDEA_SUBMITTED', String(data.id), 'idea', {
      title: String(data.title),
    });
  },

  async reviewIdea(
    actorUid: string,
    id: string,
    patch: { status?: IdeaStatus; category?: string; adminNotes?: string }
  ): Promise<void> {
    const client = requireClient();
    const dbPatch: Record<string, unknown> = {};
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.category !== undefined) dbPatch.category = sanitizeText(patch.category, 60);
    if (patch.adminNotes !== undefined) dbPatch.admin_notes = sanitizeText(patch.adminNotes, 1500);

    const { error } = await client.from('ideas').update(dbPatch).eq('id', id);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'IDEA_REVIEWED', id, 'idea', {
      status: patch.status || null,
    });
  },

  async markNotificationRead(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('notifications').update({ read: true }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async markAllNotificationsRead(recipientId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('notifications')
      .update({ read: true })
      .eq('recipient_id', recipientId)
      .eq('read', false);
    if (error) throw new Error(error.message);
  },

  async updateSettings(actorUid: string, patch: Partial<OrgSettings>): Promise<void> {
    const client = requireClient();
    const dbPatch: Record<string, unknown> = {};
    if (patch.orgName !== undefined) dbPatch.org_name = sanitizeText(patch.orgName, 80);
    if (patch.orgDescription !== undefined) dbPatch.org_description = sanitizeText(patch.orgDescription, 500);
    if (patch.logoUrl !== undefined) dbPatch.logo_url = sanitizeText(patch.logoUrl, 300);
    if (patch.timezone !== undefined) dbPatch.timezone = sanitizeText(patch.timezone, 64);
    if (patch.dateFormat !== undefined) dbPatch.date_format = patch.dateFormat;
    if (patch.notificationsEnabled !== undefined) dbPatch.notifications_enabled = patch.notificationsEnabled;
    if (patch.dailyReportReminderHour !== undefined) {
      dbPatch.daily_report_reminder_hour = Math.min(23, Math.max(0, Number(patch.dailyReportReminderHour) || 19));
    }

    const { error } = await client.from('org_settings').update(dbPatch).eq('id', 1);
    if (error) throw new Error(error.message);
    await logActivity(actorUid, 'SETTINGS_UPDATED', '1', 'org_settings', {});
  },
};
