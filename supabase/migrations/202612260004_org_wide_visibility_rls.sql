-- ==============================================================================
-- QENTAVO ORGANISATION COMMAND CENTRE — ORGANISATION-WIDE VISIBILITY RLS MIGRATION
-- Safe, idempotent migration enabling transparent organisation-wide read visibility
-- for all active predefined members across projects, tasks, ideas, daily_reports,
-- and activity_logs while keeping mutations, admin controls, and personal
-- notifications strictly isolated.
-- ==============================================================================

-- 1. Projects: All active members can view organisation projects.
--    Mutations (INSERT/DELETE = admin only, UPDATE = admin or project collaborator) remain unchanged.
DROP POLICY IF EXISTS projects_select ON public.projects;
CREATE POLICY projects_select ON public.projects
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

-- 2. Tasks: All active members can view organisation-wide tasks and progress.
--    Mutations (INSERT/DELETE = admin only, UPDATE = admin or assigned member) remain unchanged.
DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

-- 3. Ideas: All active members can view all submitted organisational ideas.
--    Mutations (author may edit while submitted; status/review fields remain admin-only) remain unchanged.
DROP POLICY IF EXISTS ideas_select ON public.ideas;
CREATE POLICY ideas_select ON public.ideas
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

-- 4. Activity Logs: All active members can read immutable organisational activity history.
--    INSERT remains bound to actor_id = auth.uid(); UPDATE/DELETE remain disallowed.
DROP POLICY IF EXISTS activity_logs_select ON public.activity_logs;
CREATE POLICY activity_logs_select ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

-- 5. Daily Reports: Re-assert shared organisation-wide read access for active members.
DROP POLICY IF EXISTS daily_reports_select ON public.daily_reports;
CREATE POLICY daily_reports_select ON public.daily_reports
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

-- 6. Supporting query indexes for organisation-wide dashboards and filtering
CREATE INDEX IF NOT EXISTS idx_tasks_status_archived ON public.tasks (is_archived, status, deadline);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity_created ON public.activity_logs (entity_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ideas_status_created ON public.ideas (status, created_at DESC);

-- ==============================================================================
-- ROLLBACK INSTRUCTIONS (If member-scoped SELECT restrictions are ever needed again):
--   Re-run the original SELECT policies from 202612220002_qentavo_rls_and_realtime.sql
--   for projects_select, tasks_select, ideas_select, and activity_logs_select.
-- ==============================================================================
