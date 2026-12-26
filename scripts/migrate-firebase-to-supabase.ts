/**
 * QENTAVO Data Migration Script (Firebase Export / Legacy JSON -> Supabase PostgreSQL)
 * Usage:
 *   SUPABASE_URL="https://<ref>.supabase.co" \
 *   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
 *   SOURCE_EXPORT_PATH="./server-data/qentavo-db.json" \
 *   npx tsx scripts/migrate-firebase-to-supabase.ts
 *
 * Safety:
 * - Never deletes source Firebase or JSON data.
 * - Maps legacy UIDs (`qnt-001`..`qnt-005`) to provisioned Supabase UUIDs via `account_id`.
 * - Preserves original created_at / updated_at timestamps.
 * - Skips invalid or duplicate records and prints a verification summary.
 */
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

interface LegacySnapshot {
  members?: Array<{
    uid: string;
    memberId: string;
    username: string;
    displayName: string;
    responsibilities?: string[];
    isActive?: boolean;
  }>;
  projects?: Array<{
    id: string;
    name: string;
    description?: string;
    ownerUid: string;
    memberUids?: string[];
    status: string;
    startDate: string;
    deadline: string;
    milestones?: unknown[];
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
  }>;
  tasks?: Array<{
    id: string;
    title: string;
    description?: string;
    assignedTo: string;
    createdBy: string;
    priority: string;
    status: string;
    progress?: number;
    projectId?: string;
    deadline: string;
    completionDate?: string;
    isArchived?: boolean;
    createdAt?: string;
    updatedAt?: string;
  }>;
  dailyReports?: Array<{
    id: string;
    memberId?: string;
    authorUid: string;
    date: string;
    completedWork: string;
    effortHours?: number;
    challenges?: string;
    ongoingWork?: string;
    nextObjectives?: string;
    ideas?: string;
    relatedProjectId?: string;
    relatedTaskId?: string;
    adminFeedback?: string;
    reviewStatus?: string;
    createdAt?: string;
  }>;
  announcements?: Array<{
    id: string;
    title: string;
    description: string;
    priority?: string;
    isPinned?: boolean;
    createdBy: string;
    createdAt?: string;
  }>;
  ideas?: Array<{
    id: string;
    title: string;
    description: string;
    problem?: string;
    solution?: string;
    expectedBenefit?: string;
    category?: string;
    relatedProjectId?: string;
    submittedBy: string;
    status?: string;
    adminNotes?: string;
    createdAt?: string;
  }>;
  activityLogs?: Array<{
    id: string;
    actorUid: string;
    eventType: string;
    resourceId: string;
    resourceType: string;
    timestamp?: string;
    metadata?: Record<string, unknown>;
  }>;
}

const LEGACY_UID_TO_ACCOUNT: Record<string, string> = {
  'qnt-001': 'QNT-001',
  'qnt-002': 'QNT-002',
  'qnt-003': 'QNT-003',
  'qnt-004': 'QNT-004',
  'qnt-005': 'QNT-005',
};

async function run(): Promise<void> {
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const sourcePath = path.resolve(process.cwd(), process.env.SOURCE_EXPORT_PATH || 'server-data/qentavo-db.json');

  if (!supabaseUrl || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables are required.');
  }

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source export file not found at ${sourcePath}`);
  }

  const raw = JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as LegacySnapshot;
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: profiles, error: profErr } = await supabase
    .from('profiles')
    .select('id, account_id, username');

  if (profErr || !profiles || profiles.length === 0) {
    throw new Error('Profiles not found in Supabase. Provision the 5 predefined accounts first.');
  }

  const accountToUuid = new Map(profiles.map((p) => [p.account_id, p.id]));
  const mapUid = (legacyUid: string): string | null => {
    const accountId = LEGACY_UID_TO_ACCOUNT[legacyUid] || legacyUid.toUpperCase();
    return accountToUuid.get(accountId) || null;
  };

  const projectIdMap = new Map<string, string>();
  const taskIdMap = new Map<string, string>();

  let migratedProjects = 0;
  for (const p of raw.projects || []) {
    const ownerId = mapUid(p.ownerUid);
    if (!ownerId || !p.name?.trim()) continue;
    const memberIds = (p.memberUids || []).map(mapUid).filter((id): id is string => Boolean(id));
    const { data, error } = await supabase
      .from('projects')
      .insert({
        name: p.name.trim().slice(0, 120),
        description: p.description || '',
        status: p.status || 'active',
        progress: 0,
        owner_id: ownerId,
        member_ids: memberIds.length ? memberIds : [ownerId],
        start_date: p.startDate,
        deadline: p.deadline,
        milestones: p.milestones || [],
        notes: p.notes || '',
        created_at: p.createdAt || new Date().toISOString(),
        updated_at: p.updatedAt || p.createdAt || new Date().toISOString(),
      })
      .select('id')
      .single();
    if (!error && data) {
      projectIdMap.set(p.id, data.id);
      migratedProjects++;
    }
  }

  let migratedTasks = 0;
  for (const t of raw.tasks || []) {
    const assignedTo = mapUid(t.assignedTo);
    const createdBy = mapUid(t.createdBy) || mapUid('qnt-001');
    if (!assignedTo || !createdBy || !t.title?.trim()) continue;
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        title: t.title.trim().slice(0, 140),
        description: t.description || '',
        assigned_to: assignedTo,
        created_by: createdBy,
        priority: t.priority || 'medium',
        status: t.status || 'not_started',
        progress: Math.min(100, Math.max(0, Number(t.progress) || 0)),
        project_id: t.projectId ? projectIdMap.get(t.projectId) || null : null,
        deadline: t.deadline,
        completion_date: t.completionDate || null,
        is_archived: Boolean(t.isArchived),
        created_at: t.createdAt || new Date().toISOString(),
        updated_at: t.updatedAt || t.createdAt || new Date().toISOString(),
      })
      .select('id')
      .single();
    if (!error && data) {
      taskIdMap.set(t.id, data.id);
      migratedTasks++;
    }
  }

  let migratedReports = 0;
  for (const r of raw.dailyReports || []) {
    const userId = mapUid(r.authorUid);
    if (!userId || !r.completedWork?.trim()) continue;
    const { error } = await supabase.from('daily_reports').insert({
      user_id: userId,
      report_date: r.date,
      completed_work: r.completedWork,
      challenges: r.challenges || '',
      next_day_plan: r.nextObjectives || '',
      ongoing_work: r.ongoingWork || '',
      ideas_notes: r.ideas || '',
      hours_worked: r.effortHours ?? null,
      related_project_id: r.relatedProjectId ? projectIdMap.get(r.relatedProjectId) || null : null,
      related_task_id: r.relatedTaskId ? taskIdMap.get(r.relatedTaskId) || null : null,
      admin_feedback: r.adminFeedback || null,
      review_status: r.reviewStatus === 'reviewed' ? 'reviewed' : 'submitted',
      created_at: r.createdAt || new Date().toISOString(),
    });
    if (!error) migratedReports++;
  }

  let migratedAnnouncements = 0;
  for (const a of raw.announcements || []) {
    const createdBy = mapUid(a.createdBy) || mapUid('qnt-001');
    if (!createdBy || !a.title?.trim()) continue;
    const { error } = await supabase.from('announcements').insert({
      title: a.title.trim().slice(0, 140),
      content: a.description || '',
      priority: a.priority || 'normal',
      is_pinned: Boolean(a.isPinned),
      created_by: createdBy,
      created_at: a.createdAt || new Date().toISOString(),
    });
    if (!error) migratedAnnouncements++;
  }

  let migratedIdeas = 0;
  for (const i of raw.ideas || []) {
    const submittedBy = mapUid(i.submittedBy);
    if (!submittedBy || !i.title?.trim()) continue;
    const { error } = await supabase.from('ideas').insert({
      title: i.title.trim().slice(0, 140),
      description: i.description || '',
      problem: i.problem || '',
      solution: i.solution || '',
      expected_benefit: i.expectedBenefit || '',
      category: i.category || null,
      related_project_id: i.relatedProjectId ? projectIdMap.get(i.relatedProjectId) || null : null,
      submitted_by: submittedBy,
      status: i.status || 'submitted',
      admin_notes: i.adminNotes || null,
      created_at: i.createdAt || new Date().toISOString(),
    });
    if (!error) migratedIdeas++;
  }

  console.log('Migration summary:', {
    projects: `${migratedProjects}/${(raw.projects || []).length}`,
    tasks: `${migratedTasks}/${(raw.tasks || []).length}`,
    daily_reports: `${migratedReports}/${(raw.dailyReports || []).length}`,
    announcements: `${migratedAnnouncements}/${(raw.announcements || []).length}`,
    ideas: `${migratedIdeas}/${(raw.ideas || []).length}`,
  });
}

run().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
