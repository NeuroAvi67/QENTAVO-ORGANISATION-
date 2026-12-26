-- ==============================================================================
-- QENTAVO ORGANISATION COMMAND CENTRE — ROW LEVEL SECURITY & REALTIME
-- Stage C & E: Strict database-level permission enforcement & live publication
-- ==============================================================================

-- Internal permission helpers (SECURITY DEFINER avoids recursive RLS reads)
CREATE OR REPLACE FUNCTION public.qentavo_is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.qentavo_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND status = 'active'
  );
$$;

-- Trigger: prevent privilege escalation & protected field tampering from browser clients
CREATE OR REPLACE FUNCTION public.qentavo_guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Never allow changing account_id, username, or role from client SDK calls
  IF NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.username IS DISTINCT FROM OLD.username
     OR NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Protected identity fields cannot be modified from client requests.';
  END IF;

  -- Non-admins cannot alter status or responsibilities, and admins cannot self-deactivate
  IF NOT public.qentavo_is_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.responsibilities IS DISTINCT FROM OLD.responsibilities THEN
      RAISE EXCEPTION 'Insufficient permissions to update member status or responsibilities.';
    END IF;
  ELSIF NEW.id = auth.uid() AND NEW.status <> 'active' THEN
    RAISE EXCEPTION 'The primary administrative account cannot deactivate itself.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_update ON public.profiles;
CREATE TRIGGER trg_guard_profile_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_guard_profile_update();

-- Trigger: non-admins updating an assigned task can only change progress/status fields
CREATE OR REPLACE FUNCTION public.qentavo_guard_task_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' OR public.qentavo_is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.is_archived THEN
    RAISE EXCEPTION 'Archived tasks cannot be modified.';
  END IF;

  IF OLD.assigned_to <> auth.uid() THEN
    RAISE EXCEPTION 'Only the assigned member or administrator may update this task.';
  END IF;

  IF NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.priority IS DISTINCT FROM OLD.priority
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.deadline IS DISTINCT FROM OLD.deadline
     OR NEW.is_archived IS DISTINCT FROM OLD.is_archived THEN
    RAISE EXCEPTION 'Only progress and status may be updated on assigned tasks.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_task_update ON public.tasks;
CREATE TRIGGER trg_guard_task_update
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_guard_task_update();

-- Trigger: project collaborators can only update milestones, shared notes, and progress
CREATE OR REPLACE FUNCTION public.qentavo_guard_project_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' OR public.qentavo_is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'archived' THEN
    RAISE EXCEPTION 'Archived projects cannot be edited.';
  END IF;

  IF NEW.name IS DISTINCT FROM OLD.name
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.member_ids IS DISTINCT FROM OLD.member_ids
     OR NEW.start_date IS DISTINCT FROM OLD.start_date
     OR NEW.deadline IS DISTINCT FROM OLD.deadline THEN
    RAISE EXCEPTION 'Only shared notes and milestone progress may be updated by project collaborators.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_project_update ON public.projects;
CREATE TRIGGER trg_guard_project_update
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_guard_project_update();

-- Trigger: daily reports & ideas lock admin review fields from non-admin mutations
CREATE OR REPLACE FUNCTION public.qentavo_guard_report_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' OR public.qentavo_is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.user_id := auth.uid();
    NEW.review_status := 'submitted';
    NEW.admin_feedback := NULL;
    RETURN NEW;
  END IF;

  IF NEW.review_status IS DISTINCT FROM OLD.review_status
     OR NEW.admin_feedback IS DISTINCT FROM OLD.admin_feedback
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Review fields cannot be altered by report authors.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_report_mutation ON public.daily_reports;
CREATE TRIGGER trg_guard_report_mutation
  BEFORE INSERT OR UPDATE ON public.daily_reports
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_guard_report_mutation();

CREATE OR REPLACE FUNCTION public.qentavo_guard_idea_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' OR public.qentavo_is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.submitted_by := auth.uid();
    NEW.status := 'submitted';
    NEW.admin_notes := NULL;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.admin_notes IS DISTINCT FROM OLD.admin_notes
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by THEN
    RAISE EXCEPTION 'Idea review status can only be changed administratively.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_idea_mutation ON public.ideas;
CREATE TRIGGER trg_guard_idea_mutation
  BEFORE INSERT OR UPDATE ON public.ideas
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_guard_idea_mutation();

-- ==============================================================================
-- ENABLE ROW LEVEL SECURITY ON EVERY APPLICATION TABLE
-- ==============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.qentavo_is_admin() OR (id = auth.uid() AND public.qentavo_is_active_member()))
  WITH CHECK (public.qentavo_is_admin() OR (id = auth.uid() AND public.qentavo_is_active_member()));

-- PROJECTS
DROP POLICY IF EXISTS projects_select ON public.projects;
CREATE POLICY projects_select ON public.projects
  FOR SELECT TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (
      public.qentavo_is_active_member()
      AND status <> 'archived'
      AND (owner_id = auth.uid() OR auth.uid() = ANY(member_ids))
    )
  );

DROP POLICY IF EXISTS projects_insert ON public.projects;
CREATE POLICY projects_insert ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_admin());

DROP POLICY IF EXISTS projects_update ON public.projects;
CREATE POLICY projects_update ON public.projects
  FOR UPDATE TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (
      public.qentavo_is_active_member()
      AND status <> 'archived'
      AND (owner_id = auth.uid() OR auth.uid() = ANY(member_ids))
    )
  )
  WITH CHECK (
    public.qentavo_is_admin()
    OR (
      public.qentavo_is_active_member()
      AND status <> 'archived'
      AND (owner_id = auth.uid() OR auth.uid() = ANY(member_ids))
    )
  );

DROP POLICY IF EXISTS projects_delete ON public.projects;
CREATE POLICY projects_delete ON public.projects
  FOR DELETE TO authenticated
  USING (public.qentavo_is_admin());

-- TASKS
DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks
  FOR SELECT TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (
      public.qentavo_is_active_member()
      AND (
        assigned_to = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.projects p
          WHERE p.id = tasks.project_id
            AND p.status <> 'archived'
            AND (p.owner_id = auth.uid() OR auth.uid() = ANY(p.member_ids))
        )
      )
    )
  );

DROP POLICY IF EXISTS tasks_insert ON public.tasks;
CREATE POLICY tasks_insert ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_admin() AND created_by = auth.uid());

DROP POLICY IF EXISTS tasks_update ON public.tasks;
CREATE POLICY tasks_update ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND assigned_to = auth.uid() AND NOT is_archived)
  )
  WITH CHECK (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND assigned_to = auth.uid() AND NOT is_archived)
  );

DROP POLICY IF EXISTS tasks_delete ON public.tasks;
CREATE POLICY tasks_delete ON public.tasks
  FOR DELETE TO authenticated
  USING (public.qentavo_is_admin());

-- DAILY REPORTS (Private to author and administrator)
DROP POLICY IF EXISTS daily_reports_select ON public.daily_reports;
CREATE POLICY daily_reports_select ON public.daily_reports
  FOR SELECT TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND user_id = auth.uid())
  );

DROP POLICY IF EXISTS daily_reports_insert ON public.daily_reports;
CREATE POLICY daily_reports_insert ON public.daily_reports
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS daily_reports_update ON public.daily_reports;
CREATE POLICY daily_reports_update ON public.daily_reports
  FOR UPDATE TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND user_id = auth.uid() AND review_status = 'submitted')
  )
  WITH CHECK (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND user_id = auth.uid())
  );

-- ANNOUNCEMENTS
DROP POLICY IF EXISTS announcements_select ON public.announcements;
CREATE POLICY announcements_select ON public.announcements
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

DROP POLICY IF EXISTS announcements_insert ON public.announcements;
CREATE POLICY announcements_insert ON public.announcements
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_admin() AND created_by = auth.uid());

DROP POLICY IF EXISTS announcements_update ON public.announcements;
CREATE POLICY announcements_update ON public.announcements
  FOR UPDATE TO authenticated
  USING (public.qentavo_is_admin())
  WITH CHECK (public.qentavo_is_admin());

DROP POLICY IF EXISTS announcements_delete ON public.announcements;
CREATE POLICY announcements_delete ON public.announcements
  FOR DELETE TO authenticated
  USING (public.qentavo_is_admin());

-- IDEAS
DROP POLICY IF EXISTS ideas_select ON public.ideas;
CREATE POLICY ideas_select ON public.ideas
  FOR SELECT TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (
      public.qentavo_is_active_member()
      AND (submitted_by = auth.uid() OR status = 'approved')
    )
  );

DROP POLICY IF EXISTS ideas_insert ON public.ideas;
CREATE POLICY ideas_insert ON public.ideas
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_active_member() AND submitted_by = auth.uid());

DROP POLICY IF EXISTS ideas_update ON public.ideas;
CREATE POLICY ideas_update ON public.ideas
  FOR UPDATE TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND submitted_by = auth.uid() AND status = 'submitted')
  )
  WITH CHECK (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND submitted_by = auth.uid())
  );

DROP POLICY IF EXISTS ideas_delete ON public.ideas;
CREATE POLICY ideas_delete ON public.ideas
  FOR DELETE TO authenticated
  USING (public.qentavo_is_admin());

-- ACTIVITY LOGS (Immutable; members see their own logs, admins see full history)
DROP POLICY IF EXISTS activity_logs_select ON public.activity_logs;
CREATE POLICY activity_logs_select ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND actor_id = auth.uid())
  );

DROP POLICY IF EXISTS activity_logs_insert ON public.activity_logs;
CREATE POLICY activity_logs_insert ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.qentavo_is_active_member() AND actor_id = auth.uid());

-- NOTIFICATIONS
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member() AND recipient_id = auth.uid());

DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.qentavo_is_admin()
    OR (public.qentavo_is_active_member() AND recipient_id = auth.uid())
  );

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (public.qentavo_is_active_member() AND recipient_id = auth.uid())
  WITH CHECK (public.qentavo_is_active_member() AND recipient_id = auth.uid());

-- ORG SETTINGS
DROP POLICY IF EXISTS org_settings_select ON public.org_settings;
CREATE POLICY org_settings_select ON public.org_settings
  FOR SELECT TO authenticated
  USING (public.qentavo_is_active_member());

DROP POLICY IF EXISTS org_settings_update ON public.org_settings;
CREATE POLICY org_settings_update ON public.org_settings
  FOR UPDATE TO authenticated
  USING (public.qentavo_is_admin())
  WITH CHECK (public.qentavo_is_admin());

-- AI RATE LIMITS (Read/insert strictly via Edge Functions using service_role, or own count read)
DROP POLICY IF EXISTS ai_rate_limits_select ON public.ai_rate_limits;
CREATE POLICY ai_rate_limits_select ON public.ai_rate_limits
  FOR SELECT TO authenticated
  USING (public.qentavo_is_admin() OR user_id = auth.uid());

-- ==============================================================================
-- REALTIME PUBLICATION (Respects RLS automatically in Supabase Realtime)
-- ==============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE
  public.tasks,
  public.daily_reports,
  public.projects,
  public.announcements,
  public.ideas,
  public.activity_logs,
  public.notifications;
