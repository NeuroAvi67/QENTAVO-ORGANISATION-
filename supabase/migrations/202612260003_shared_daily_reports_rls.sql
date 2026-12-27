-- ==============================================================================
-- QENTAVO ORGANISATION COMMAND CENTRE — SHARED DAILY REPORTS RLS UPDATE
-- Allows all active QENTAVO members to read all members' daily reports and
-- receive Supabase Realtime updates when any member submits or updates a report.
-- Author/admin edit and review restrictions remain enforced via update policies
-- and triggers (qentavo_guard_report_mutation).
-- ==============================================================================

DROP POLICY IF EXISTS daily_reports_select ON public.daily_reports;
CREATE POLICY daily_reports_select ON public.daily_reports
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());
