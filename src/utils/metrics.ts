import { getRollingWindowDates } from './date';
import type {
  DailyReportRecord,
  IdeaRecord,
  MemberContributionSummary,
  MemberProfile,
  ProjectRecord,
  TaskRecord,
  WeeklyOrganisationReport,
} from '../types/qentavo';

export function computeProjectProgress(project: ProjectRecord, tasks: TaskRecord[]): number {
  const projectTasks = tasks.filter((t) => t.projectId === project.id && !t.isArchived);
  const totalMilestones = project.milestones.length;
  const completedMilestones = project.milestones.filter((m) => m.completed).length;

  if (projectTasks.length === 0 && totalMilestones === 0) {
    return project.status === 'completed' ? 100 : 0;
  }

  let taskScore = 0;
  if (projectTasks.length > 0) {
    taskScore = projectTasks.reduce((acc, t) => acc + t.progress, 0) / projectTasks.length;
  }

  let milestoneScore = 0;
  if (totalMilestones > 0) {
    milestoneScore = (completedMilestones / totalMilestones) * 100;
  }

  if (projectTasks.length > 0 && totalMilestones > 0) {
    return Math.round((taskScore + milestoneScore) / 2);
  }
  return Math.round(projectTasks.length > 0 ? taskScore : milestoneScore);
}

export function computeMemberContributions(
  members: MemberProfile[],
  tasks: TaskRecord[],
  reports: DailyReportRecord[],
  projects: ProjectRecord[],
  ideas: IdeaRecord[]
): MemberContributionSummary[] {
  const activeTasks = tasks.filter((t) => !t.isArchived);

  return members.map((member) => {
    const memberTasks = activeTasks.filter((t) => t.assignedTo === member.uid);
    const memberReports = reports.filter((r) => r.authorUid === member.uid);
    const memberIdeas = ideas.filter((i) => i.submittedBy === member.uid);
    const memberProjects = projects.filter(
      (p) => p.status !== 'archived' && (p.ownerUid === member.uid || p.memberUids.includes(member.uid))
    );
    const milestonesCompleted = memberProjects.reduce(
      (sum, p) => sum + p.milestones.filter((m) => m.completed).length,
      0
    );
    const totalHoursLogged = Number(
      memberReports.reduce((sum, r) => sum + (Number(r.effortHours) || 0), 0).toFixed(1)
    );

    return {
      uid: member.uid,
      memberId: member.memberId,
      displayName: member.displayName,
      isActive: member.isActive,
      tasksAssigned: memberTasks.length,
      tasksCompleted: memberTasks.filter((t) => t.status === 'completed').length,
      tasksInProgress: memberTasks.filter((t) => t.status === 'in_progress' || t.status === 'under_review').length,
      tasksPending: memberTasks.filter((t) => t.status === 'not_started').length,
      tasksBlocked: memberTasks.filter((t) => t.status === 'blocked').length,
      reportsSubmitted: memberReports.length,
      ideasSubmitted: memberIdeas.length,
      ideasApproved: memberIdeas.filter((i) => i.status === 'approved').length,
      projectsParticipated: memberProjects.length,
      milestonesCompleted,
      responsibilitiesCount: member.responsibilities.length,
      totalHoursLogged,
    };
  });
}

export interface DailyActivityPoint {
  date: string;
  label: string;
  reportsSubmitted: number;
  tasksCompleted: number;
  reportingMembersCount: number;
  totalEffortHours: number;
}

export function computeDailyActivitySeries(
  anchorIso: string,
  days: number,
  tasks: TaskRecord[],
  reports: DailyReportRecord[]
): DailyActivityPoint[] {
  const { dates } = getRollingWindowDates(anchorIso, days);
  return dates.map((iso) => {
    const [, m, d] = iso.split('-');
    const dayReports = reports.filter((r) => String(r.date).slice(0, 10) === iso);
    const reportsSubmitted = dayReports.length;
    const reportingMembersCount = new Set(dayReports.map((r) => r.authorUid)).size;
    const totalEffortHours = Number(
      dayReports.reduce((sum, r) => sum + (Number(r.effortHours) || 0), 0).toFixed(1)
    );
    const tasksCompleted = tasks.filter(
      (t) =>
        !t.isArchived &&
        t.status === 'completed' &&
        (t.completionDate?.slice(0, 10) || t.updatedAt.slice(0, 10)) === iso
    ).length;
    return {
      date: iso,
      label: `${d}/${m}`,
      reportsSubmitted,
      tasksCompleted,
      reportingMembersCount,
      totalEffortHours,
    };
  });
}

export function generateWeeklyOrganisationReport(
  anchorIso: string,
  members: MemberProfile[],
  tasks: TaskRecord[],
  reports: DailyReportRecord[],
  projects: ProjectRecord[],
  ideas: IdeaRecord[]
): WeeklyOrganisationReport {
  const { start: weekStart, end: weekEnd } = getRollingWindowDates(anchorIso, 7);
  const memberByUid = new Map(members.map((m) => [m.uid, m]));

  const nonArchivedTasks = tasks.filter((t) => !t.isArchived);
  const completedThisWeek = nonArchivedTasks.filter((t) => {
    if (t.status !== 'completed') return false;
    const compDate = (t.completionDate || t.updatedAt).slice(0, 10);
    return compDate >= weekStart && compDate <= weekEnd;
  });

  const pendingTasks = nonArchivedTasks.filter((t) => t.status !== 'completed');
  const reportsThisWeek = reports.filter((r) => r.date >= weekStart && r.date <= weekEnd);

  const reportingUids = new Set(reportsThisWeek.map((r) => r.authorUid));
  const missingReportMembers = members
    .filter((m) => m.isActive && !reportingUids.has(m.uid))
    .map((m) => ({
      uid: m.uid,
      memberId: m.memberId,
      displayName: m.displayName,
    }));

  const projectSummaries = projects
    .filter((p) => p.status !== 'archived')
    .map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      progressPercent: computeProjectProgress(p, nonArchivedTasks),
      completedMilestones: p.milestones.filter((m) => m.completed).length,
      totalMilestones: p.milestones.length,
    }));

  const memberSummaries = computeMemberContributions(
    members,
    nonArchivedTasks,
    reportsThisWeek,
    projects,
    ideas
  );

  const majorChallenges = reportsThisWeek
    .filter((r) => r.challenges && r.challenges.trim().length > 0)
    .map((r) => ({
      memberName: memberByUid.get(r.authorUid)?.displayName || r.memberId,
      date: r.date,
      challenge: r.challenges.trim(),
    }));

  const ideasThisWeek = ideas.filter((i) => i.createdAt.slice(0, 10) >= weekStart && i.createdAt.slice(0, 10) <= weekEnd);
  const importantIdeas = ideasThisWeek.map((i) => ({
    title: i.title,
    submittedBy: memberByUid.get(i.submittedBy)?.displayName || i.submittedBy,
    status: i.status,
    benefit: i.expectedBenefit,
  }));

  const achievements: string[] = [];
  for (const t of completedThisWeek.slice(0, 8)) {
    const ownerName = memberByUid.get(t.assignedTo)?.displayName || 'Assignee';
    achievements.push(`Task completed: "${t.title}" (${ownerName})`);
  }
  for (const p of projects) {
    for (const m of p.milestones) {
      if (m.completed && m.dueDate >= weekStart && m.dueDate <= weekEnd) {
        achievements.push(`Milestone achieved in ${p.name}: "${m.title}"`);
      }
    }
  }

  const nextWeekPriorities = reportsThisWeek
    .filter((r) => r.nextObjectives && r.nextObjectives.trim().length > 0)
    .map((r) => ({
      memberName: memberByUid.get(r.authorUid)?.displayName || r.memberId,
      objective: r.nextObjectives.trim(),
    }));

  return {
    weekStart,
    weekEnd,
    generatedAt: new Date().toISOString(),
    totalTasksCompletedThisWeek: completedThisWeek.length,
    totalTasksPending: pendingTasks.length,
    totalReportsSubmittedThisWeek: reportsThisWeek.length,
    missingReportMembers,
    projectSummaries,
    memberSummaries,
    majorChallenges,
    importantIdeas,
    achievements,
    nextWeekPriorities,
  };
}
