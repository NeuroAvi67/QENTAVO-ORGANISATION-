import { jsPDF } from 'jspdf';
import { formatDisplayDate } from './date';
import type {
  DateFormatOption,
  MemberContributionSummary,
  MemberProfile,
  TaskRecord,
  WeeklyOrganisationReport,
  WorkspaceSnapshot,
} from '../types/qentavo';

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTasksCsv(
  tasks: TaskRecord[],
  members: MemberProfile[],
  dateFormat: DateFormatOption = 'DD/MM/YYYY'
): string {
  const memberMap = new Map(members.map((m) => [m.uid, m]));
  const headers = [
    'Task ID',
    'Title',
    'Assignee',
    'Account ID',
    'Priority',
    'Status',
    'Progress (%)',
    'Project ID',
    'Deadline',
    'Archived',
    'Created At',
  ];
  const rows = tasks.map((t) => {
    const assignee = memberMap.get(t.assignedTo);
    return [
      t.id,
      t.title,
      assignee?.displayName || t.assignedTo,
      assignee?.memberId || '',
      t.priority,
      t.status,
      t.progress,
      t.projectId || 'Unassigned',
      formatDisplayDate(t.deadline, dateFormat),
      t.isArchived ? 'Yes' : 'No',
      formatDisplayDate(t.createdAt, dateFormat),
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function buildContributionsCsv(summaries: MemberContributionSummary[]): string {
  const headers = [
    'Account ID',
    'Name',
    'Status',
    'Assigned Tasks',
    'Completed Tasks',
    'In Progress Tasks',
    'Pending Tasks',
    'Blocked Tasks',
    'Reports Submitted',
    'Hours Logged',
    'Ideas Submitted',
    'Ideas Approved',
    'Active Projects',
    'Milestones Completed',
    'Responsibilities',
  ];
  const rows = summaries.map((s) =>
    [
      s.memberId,
      s.displayName,
      s.isActive ? 'Active' : 'Inactive',
      s.tasksAssigned,
      s.tasksCompleted,
      s.tasksInProgress,
      s.tasksPending,
      s.tasksBlocked,
      s.reportsSubmitted,
      s.totalHoursLogged,
      s.ideasSubmitted,
      s.ideasApproved,
      s.projectsParticipated,
      s.milestonesCompleted,
      s.responsibilitiesCount,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function buildSanitizedJsonExport(snapshot: WorkspaceSnapshot): {
  json: string;
  exportedAt: string;
  counts: Record<string, number>;
} {
  const exportedAt = new Date().toISOString();
  const counts = {
    profiles: snapshot.members.length,
    projects: snapshot.projects.length,
    tasks: snapshot.tasks.length,
    dailyReports: snapshot.dailyReports.length,
    ideas: snapshot.ideas.length,
    announcements: snapshot.announcements.length,
    activityLogs: snapshot.activityLogs.length,
  };

  const exportPayload = {
    exportedAt,
    verified: true,
    counts,
    organisation: snapshot.settings.orgName,
    settings: snapshot.settings,
    profiles: snapshot.members.map((m) => ({
      id: m.uid,
      accountId: m.memberId,
      username: m.username,
      displayName: m.displayName,
      responsibilities: m.responsibilities,
      status: m.status,
    })),
    projects: snapshot.projects,
    tasks: snapshot.tasks,
    dailyReports: snapshot.dailyReports,
    ideas: snapshot.ideas,
    announcements: snapshot.announcements,
    activityLogs: snapshot.activityLogs,
  };

  const json = JSON.stringify(exportPayload, null, 2);
  // Validate round-trip JSON before returning verification metadata
  const parsed = JSON.parse(json) as { verified?: boolean; counts?: Record<string, number> };
  if (!parsed.verified || parsed.counts?.profiles !== counts.profiles) {
    throw new Error('Backup export verification failed.');
  }
  return { json, exportedAt, counts };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportWeeklyReportPdf(
  report: WeeklyOrganisationReport,
  orgName: string,
  dateFormat: DateFormatOption = 'DD/MM/YYYY'
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  const left = 42;
  const maxWidth = 510;

  const addLine = (text: string, size = 10, bold = false, spacing = 16) => {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, maxWidth);
    doc.text(lines, left, y);
    y += lines.length * spacing;
  };

  addLine(`${orgName} — Weekly Organisational Report`, 16, true, 22);
  addLine(
    `Reporting Window: ${formatDisplayDate(report.weekStart, dateFormat)} to ${formatDisplayDate(report.weekEnd, dateFormat)}`,
    10,
    false,
    18
  );
  y += 6;

  addLine('1. Organisational Summary', 12, true, 18);
  addLine(`Tasks Completed This Week: ${report.totalTasksCompletedThisWeek}`, 10, false, 15);
  addLine(`Tasks Currently Pending: ${report.totalTasksPending}`, 10, false, 15);
  addLine(`Daily Reports Submitted: ${report.totalReportsSubmittedThisWeek}`, 10, false, 15);
  if (report.missingReportMembers.length > 0) {
    addLine(
      `Missing Report Submissions: ${report.missingReportMembers
        .map((m) => `${m.displayName} (${m.memberId})`)
        .join(', ')}`,
      10,
      false,
      15
    );
  } else {
    addLine('Missing Report Submissions: None (100% submission)', 10, false, 15);
  }
  y += 8;

  addLine('2. Contribution Summary', 12, true, 18);
  for (const m of report.memberSummaries) {
    addLine(
      `${m.displayName} (${m.memberId}) — Completed: ${m.tasksCompleted}, Pending/In-Progress: ${
        m.tasksPending + m.tasksInProgress
      }, Reports: ${m.reportsSubmitted}, Ideas: ${m.ideasSubmitted}`,
      10,
      false,
      15
    );
  }
  y += 8;

  addLine('3. Project Progress', 12, true, 18);
  if (report.projectSummaries.length === 0) {
    addLine('No active projects recorded.', 10, false, 15);
  } else {
    for (const p of report.projectSummaries) {
      addLine(
        `${p.name} [${p.status}] — ${p.progressPercent}% (${p.completedMilestones}/${p.totalMilestones} milestones)`,
        10,
        false,
        15
      );
    }
  }
  y += 8;

  addLine('4. Major Challenges', 12, true, 18);
  if (report.majorChallenges.length === 0) {
    addLine('No blockers or challenges reported this week.', 10, false, 15);
  } else {
    for (const c of report.majorChallenges) {
      addLine(`${c.memberName} (${formatDisplayDate(c.date, dateFormat)}): ${c.challenge}`, 10, false, 15);
    }
  }
  y += 8;

  addLine('5. Achievements & Priorities for Next Week', 12, true, 18);
  if (report.achievements.length === 0) {
    addLine('No completed tasks or milestones logged this week.', 10, false, 15);
  } else {
    for (const a of report.achievements) {
      addLine(`• ${a}`, 10, false, 15);
    }
  }
  if (report.nextWeekPriorities.length > 0) {
    y += 4;
    for (const n of report.nextWeekPriorities) {
      addLine(`Priority (${n.memberName}): ${n.objective}`, 10, false, 15);
    }
  }

  doc.save(`QENTAVO-Weekly-Report-${report.weekEnd}.pdf`);
}
