export type MemberId = 'QNT-001' | 'QNT-002' | 'QNT-003' | 'QNT-004' | 'QNT-005';
export type UserRole = 'admin' | 'member';
export type ProfileStatus = 'active' | 'inactive' | 'disabled';

export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type TaskStatus = 'not_started' | 'in_progress' | 'under_review' | 'completed' | 'blocked';
export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'archived';
export type AnnouncementPriority = 'normal' | 'important' | 'urgent';
export type IdeaStatus = 'submitted' | 'under_review' | 'approved' | 'rejected' | 'archived';
export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
export type RealtimeConnectionState = 'connected' | 'connecting' | 'reconnecting' | 'offline';

export type AssistantMode =
  | 'org_assistant'
  | 'task_assistant'
  | 'report_summariser'
  | 'productivity_assistant'
  | 'idea_assistant'
  | 'admin_insights';

export type NotificationType =
  | 'task_assigned'
  | 'deadline_reminder'
  | 'project_update'
  | 'announcement'
  | 'report_confirmed'
  | 'admin_feedback'
  | 'org_change';

export interface MemberProfile {
  uid: string;
  memberId: MemberId;
  username: string;
  displayName: string;
  role: UserRole; // Internal permission flag only — NEVER display in UI
  status: ProfileStatus;
  avatarUrl?: string | null;
  responsibilities: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  assignedTo: string;
  createdBy: string;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  projectId: string;
  deadline: string; // YYYY-MM-DD
  completionDate?: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyReportRecord {
  id: string;
  memberId: MemberId;
  authorUid: string;
  date: string; // YYYY-MM-DD
  completedWork: string;
  effortHours?: number;
  challenges: string;
  ongoingWork: string;
  nextObjectives: string;
  ideas: string;
  relatedProjectId?: string;
  relatedTaskId?: string;
  adminFeedback?: string;
  reviewStatus: 'submitted' | 'reviewed';
  createdAt: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  completed: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  ownerUid: string;
  memberUids: string[];
  status: ProjectStatus;
  progress: number;
  startDate: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD
  milestones: ProjectMilestone[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  description: string;
  priority: AnnouncementPriority;
  createdBy: string;
  isPinned: boolean;
  createdAt: string;
}

export interface IdeaRecord {
  id: string;
  title: string;
  description: string;
  problem: string;
  solution: string;
  expectedBenefit: string;
  relatedProjectId?: string;
  submittedBy: string;
  status: IdeaStatus;
  category?: string;
  adminNotes?: string;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  actorUid: string;
  eventType: string;
  resourceId: string;
  resourceType: string;
  timestamp: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  type: NotificationType;
  message: string;
  read: boolean;
  relatedResourceId?: string;
  createdAt: string;
}

export interface OrgSettings {
  orgName: string;
  orgDescription: string;
  logoUrl: string;
  timezone: string;
  dateFormat: DateFormatOption;
  notificationsEnabled: boolean;
  dailyReportReminderHour: number;
  updatedAt: string;
}

export interface WorkspaceSnapshot {
  members: MemberProfile[];
  tasks: TaskRecord[];
  dailyReports: DailyReportRecord[];
  projects: ProjectRecord[];
  announcements: AnnouncementRecord[];
  ideas: IdeaRecord[];
  activityLogs: ActivityLogRecord[];
  notifications: NotificationRecord[];
  settings: OrgSettings;
}

export interface MemberContributionSummary {
  uid: string;
  memberId: MemberId;
  displayName: string;
  isActive: boolean;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksInProgress: number;
  tasksPending: number;
  tasksBlocked: number;
  reportsSubmitted: number;
  ideasSubmitted: number;
  ideasApproved: number;
  projectsParticipated: number;
  milestonesCompleted: number;
  responsibilitiesCount: number;
  totalHoursLogged: number;
}

export interface WeeklyOrganisationReport {
  weekStart: string;
  weekEnd: string;
  generatedAt: string;
  totalTasksCompletedThisWeek: number;
  totalTasksPending: number;
  totalReportsSubmittedThisWeek: number;
  missingReportMembers: { uid: string; memberId: MemberId; displayName: string }[];
  projectSummaries: {
    id: string;
    name: string;
    status: ProjectStatus;
    progressPercent: number;
    completedMilestones: number;
    totalMilestones: number;
  }[];
  memberSummaries: MemberContributionSummary[];
  majorChallenges: { memberName: string; date: string; challenge: string }[];
  importantIdeas: { title: string; submittedBy: string; status: IdeaStatus; benefit: string }[];
  achievements: string[];
  nextWeekPriorities: { memberName: string; objective: string }[];
}
