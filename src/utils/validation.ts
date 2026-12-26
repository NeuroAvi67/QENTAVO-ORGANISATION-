import { isValidIsoDate } from './date';
import type {
  AnnouncementPriority,
  IdeaStatus,
  MemberId,
  ProjectMilestone,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
} from '../types/qentavo';

export const PREDEFINED_MEMBER_IDS: readonly MemberId[] = [
  'QNT-001',
  'QNT-002',
  'QNT-003',
  'QNT-004',
  'QNT-005',
];

export const TASK_STATUSES: readonly TaskStatus[] = [
  'not_started',
  'in_progress',
  'under_review',
  'completed',
  'blocked',
];

export const TASK_PRIORITIES: readonly TaskPriority[] = [
  'low',
  'medium',
  'high',
  'critical',
];

export const PROJECT_STATUSES: readonly ProjectStatus[] = [
  'planning',
  'active',
  'on_hold',
  'completed',
  'archived',
];

export const ANNOUNCEMENT_PRIORITIES: readonly AnnouncementPriority[] = [
  'normal',
  'important',
  'urgent',
];

export const IDEA_STATUSES: readonly IdeaStatus[] = [
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'archived',
];

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim().slice(0, maxLen);
}

export function validateTaskInput(input: {
  title?: unknown;
  description?: unknown;
  assignedTo?: unknown;
  priority?: unknown;
  status?: unknown;
  progress?: unknown;
  projectId?: unknown;
  deadline?: unknown;
}, validMemberUids: string[]): { valid: true; errors: [] } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  const title = sanitizeText(input.title, 140);
  if (title.length < 2) errors.push('Task title must be at least 2 characters.');

  if (typeof input.assignedTo !== 'string' || !validMemberUids.includes(input.assignedTo)) {
    errors.push('Assigned member must be a valid organisation member.');
  }
  if (typeof input.priority !== 'string' || !TASK_PRIORITIES.includes(input.priority as TaskPriority)) {
    errors.push('Invalid task priority.');
  }
  if (typeof input.status !== 'string' || !TASK_STATUSES.includes(input.status as TaskStatus)) {
    errors.push('Invalid task status.');
  }
  const progress = Number(input.progress);
  if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
    errors.push('Progress must be a number between 0 and 100.');
  }
  if (typeof input.deadline !== 'string' || !isValidIsoDate(input.deadline)) {
    errors.push('Deadline must be a valid date (YYYY-MM-DD).');
  }
  if (input.projectId !== undefined && typeof input.projectId !== 'string') {
    errors.push('Project association must be a valid identifier.');
  }
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

export function validateDailyReportInput(input: {
  date?: unknown;
  completedWork?: unknown;
  effortHours?: unknown;
}): { valid: true; errors: [] } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (typeof input.date !== 'string' || !isValidIsoDate(input.date)) {
    errors.push('Report date must be a valid calendar date.');
  }
  const completedWork = sanitizeText(input.completedWork, 3000);
  if (completedWork.length < 3) {
    errors.push('Completed work summary must be at least 3 characters.');
  }
  if (input.effortHours !== undefined && input.effortHours !== '' && input.effortHours !== null) {
    const hrs = Number(input.effortHours);
    if (!Number.isFinite(hrs) || hrs < 0 || hrs > 24) {
      errors.push('Effort hours must be between 0 and 24.');
    }
  }
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

export function validateProjectInput(input: {
  name?: unknown;
  memberUids?: unknown;
  status?: unknown;
  startDate?: unknown;
  deadline?: unknown;
  milestones?: unknown;
}, validMemberUids: string[]): { valid: true; errors: [] } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  const name = sanitizeText(input.name, 120);
  if (name.length < 2) errors.push('Project name must be at least 2 characters.');

  if (!Array.isArray(input.memberUids) || input.memberUids.length === 0) {
    errors.push('Project must include at least one team member.');
  } else if (input.memberUids.some((uid) => typeof uid !== 'string' || !validMemberUids.includes(uid))) {
    errors.push('All project members must be valid organisation members.');
  }

  if (typeof input.status !== 'string' || !PROJECT_STATUSES.includes(input.status as ProjectStatus)) {
    errors.push('Invalid project status.');
  }
  if (typeof input.startDate !== 'string' || !isValidIsoDate(input.startDate)) {
    errors.push('Start date must be a valid date.');
  }
  if (typeof input.deadline !== 'string' || !isValidIsoDate(input.deadline)) {
    errors.push('Deadline must be a valid date.');
  }
  if (
    typeof input.startDate === 'string' &&
    typeof input.deadline === 'string' &&
    isValidIsoDate(input.startDate) &&
    isValidIsoDate(input.deadline) &&
    input.deadline < input.startDate
  ) {
    errors.push('Project deadline cannot precede start date.');
  }
  if (input.milestones !== undefined) {
    if (!Array.isArray(input.milestones) || input.milestones.length > 30) {
      errors.push('Milestones must be an array of at most 30 items.');
    } else {
      for (const m of input.milestones as Partial<ProjectMilestone>[]) {
        if (!m || typeof m.title !== 'string' || m.title.trim().length < 1 || !isValidIsoDate(String(m.dueDate || ''))) {
          errors.push('Every milestone requires a title and valid due date.');
          break;
        }
      }
    }
  }
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

export function validateAnnouncementInput(input: {
  title?: unknown;
  description?: unknown;
  priority?: unknown;
}): { valid: true; errors: [] } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (sanitizeText(input.title, 140).length < 2) errors.push('Announcement title is required.');
  if (sanitizeText(input.description, 4000).length < 3) errors.push('Announcement description is required.');
  if (typeof input.priority !== 'string' || !ANNOUNCEMENT_PRIORITIES.includes(input.priority as AnnouncementPriority)) {
    errors.push('Invalid announcement priority.');
  }
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

export function validateIdeaInput(input: {
  title?: unknown;
  description?: unknown;
  problem?: unknown;
  solution?: unknown;
  expectedBenefit?: unknown;
}): { valid: true; errors: [] } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (sanitizeText(input.title, 140).length < 2) errors.push('Idea title is required.');
  if (sanitizeText(input.description, 3000).length < 3) errors.push('Idea description is required.');
  if (sanitizeText(input.problem, 2000).length < 3) errors.push('Problem statement is required.');
  if (sanitizeText(input.solution, 2000).length < 3) errors.push('Proposed solution is required.');
  if (sanitizeText(input.expectedBenefit, 1500).length < 2) errors.push('Expected benefit is required.');
  return errors.length === 0 ? { valid: true, errors: [] } : { valid: false, errors };
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (password.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  if (/^CHANGE_ME_/i.test(password)) {
    return 'Please replace placeholder credentials with a unique password.';
  }
  return null;
}
