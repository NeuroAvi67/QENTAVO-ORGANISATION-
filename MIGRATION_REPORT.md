# QENTAVO — Firebase to Supabase Data Migration Report

## 1. Source Audit Findings
- **Local Store Inspected**: `server-data/qentavo-db.json`
- **Source Records Present at Migration Start**:
  - `members`: 5 predefined accounts (`QNT-001` Atharv, `QNT-002` Salom, `QNT-003` Pihu, `QNT-004` Ayaz, `QNT-005` Chitrarth)
  - `projects`: 0
  - `tasks`: 0
  - `daily_reports`: 0
  - `announcements`: 0
  - `ideas`: 0
  - `activity_logs`: 0
  - `org_settings`: 1 default configuration (`QENTAVO`, `Asia/Kolkata`, `DD/MM/YYYY`)
- **Result**: No synthetic or fabricated historical records were generated. The PostgreSQL schema (`supabase/migrations/202612220001_qentavo_schema.sql`) initialises an empty operational workspace with default `org_settings` (`id = 1`), and `qentavo-provision` populates the 5 predefined accounts cleanly.

## 2. Schema Field Mapping (Legacy -> Supabase PostgreSQL)
| Legacy Collection / Store | Supabase Table | Key Field Mapping |
| :--- | :--- | :--- |
| `users` (`uid`, `memberId`, `isActive`) | `profiles` | `id` (Supabase Auth UUID), `account_id` (`QNT-001`..`QNT-005`), `status` (`active`/`inactive`/`disabled`), `responsibilities` (`jsonb`) |
| `tasks` (`assignedTo`, `createdBy`, `projectId`, `isArchived`) | `tasks` | `assigned_to`, `created_by`, `project_id` (UUID FK -> `projects.id`), `is_archived` |
| `dailyReports` (`authorUid`, `date`, `nextObjectives`, `effortHours`) | `daily_reports` | `user_id`, `report_date`, `next_day_plan`, `hours_worked`, `ongoing_work`, `ideas_notes` |
| `projects` (`ownerUid`, `memberUids`) | `projects` | `owner_id`, `member_ids` (`uuid[]`), `milestones` (`jsonb`) |
| `announcements` (`description`, `createdBy`) | `announcements` | `content`, `created_by`, `is_pinned`, `priority` |
| `ideas` (`submittedBy`, `expectedBenefit`, `adminNotes`) | `ideas` | `submitted_by`, `expected_benefit`, `admin_notes`, `category` |
| `activityLogs` (`actorUid`, `eventType`, `resourceType`, `resourceId`) | `activity_logs` | `actor_id`, `action`, `entity_type`, `entity_id`, `metadata` |
| `notifications` (`recipientUid`) | `notifications` | `recipient_id`, `related_resource_id` |
| `settings` | `org_settings` | Singleton row (`id = 1`) |

## 3. Importing External Firebase Exports
If you have records exported from an external Firestore database, run:
```bash
SUPABASE_URL="https://tizdwunijyagnfkydisz.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
SOURCE_EXPORT_PATH="./path/to/export.json" \
npx tsx scripts/migrate-firebase-to-supabase.ts
```
External Firebase source data is never deleted automatically by this migration tool.
