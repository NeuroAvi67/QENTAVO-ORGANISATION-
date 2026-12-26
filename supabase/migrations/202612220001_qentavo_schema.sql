-- ==============================================================================
-- QENTAVO ORGANISATION COMMAND CENTRE — POSTGRESQL SCHEMA MIGRATION
-- Stage C: Core tables, foreign keys, constraints, indexes, and timestamps
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.qentavo_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. PROFILES (Predefined 5 QENTAVO accounts; role is internal-only, never shown in UI)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id text NOT NULL UNIQUE CHECK (account_id IN ('QNT-001', 'QNT-002', 'QNT-003', 'QNT-004', 'QNT-005')),
  username text NOT NULL UNIQUE CHECK (username IN ('Atharv', 'Salom', 'Pihu', 'Ayaz', 'Chitrarth')),
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 2 AND 80),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'disabled')),
  avatar_url text,
  responsibilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_qnt001_admin CHECK (
    (account_id = 'QNT-001' AND username = 'Atharv' AND role = 'admin')
    OR
    (account_id <> 'QNT-001' AND role = 'member')
  )
);

CREATE INDEX IF NOT EXISTS idx_profiles_account_id ON public.profiles(account_id);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

-- 2. PROJECTS (Created before tasks/daily_reports for foreign key integrity)
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('planning', 'active', 'on_hold', 'completed', 'archived')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  member_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  deadline date NOT NULL DEFAULT CURRENT_DATE,
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_valid_dates CHECK (deadline >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_member_ids ON public.projects USING gin(member_ids);

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

-- 3. TASKS
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description text NOT NULL DEFAULT '',
  assigned_to uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'under_review', 'completed', 'blocked')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  deadline date NOT NULL,
  completion_date timestamptz,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status_deadline ON public.tasks(status, deadline);
CREATE INDEX IF NOT EXISTS idx_tasks_updated_at ON public.tasks(updated_at DESC);

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

-- 4. DAILY REPORTS
CREATE TABLE IF NOT EXISTS public.daily_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  report_date date NOT NULL,
  completed_work text NOT NULL CHECK (char_length(trim(completed_work)) >= 3),
  challenges text NOT NULL DEFAULT '',
  next_day_plan text NOT NULL DEFAULT '',
  ongoing_work text NOT NULL DEFAULT '',
  ideas_notes text NOT NULL DEFAULT '',
  hours_worked numeric(4,2) CHECK (hours_worked IS NULL OR (hours_worked >= 0 AND hours_worked <= 24)),
  related_project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  related_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  admin_feedback text,
  review_status text NOT NULL DEFAULT 'submitted' CHECK (review_status IN ('submitted', 'reviewed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_reports_user_date ON public.daily_reports(user_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_reports_report_date ON public.daily_reports(report_date DESC);

DROP TRIGGER IF EXISTS trg_daily_reports_updated_at ON public.daily_reports;
CREATE TRIGGER trg_daily_reports_updated_at
  BEFORE UPDATE ON public.daily_reports
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

-- 5. ANNOUNCEMENTS
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  content text NOT NULL CHECK (char_length(trim(content)) >= 3),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
  is_pinned boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcements_pinned_created ON public.announcements(is_pinned DESC, created_at DESC);

-- 6. IDEAS
CREATE TABLE IF NOT EXISTS public.ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description text NOT NULL CHECK (char_length(trim(description)) >= 3),
  problem text NOT NULL DEFAULT '',
  solution text NOT NULL DEFAULT '',
  expected_benefit text NOT NULL DEFAULT '',
  category text,
  related_project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  submitted_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected', 'archived')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ideas_submitted_by ON public.ideas(submitted_by);
CREATE INDEX IF NOT EXISTS idx_ideas_status_created ON public.ideas(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_ideas_updated_at ON public.ideas;
CREATE TRIGGER trg_ideas_updated_at
  BEFORE UPDATE ON public.ideas
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

-- 7. ACTIVITY LOGS (Immutable audit history)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_id, created_at DESC);

-- 8. OPERATIONAL SUPPORT TABLES (In-app notifications & Singleton org settings)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'task_assigned',
    'deadline_reminder',
    'project_update',
    'announcement',
    'report_confirmed',
    'admin_feedback',
    'org_change'
  )),
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  related_resource_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON public.notifications(recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.org_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  org_name text NOT NULL DEFAULT 'QENTAVO',
  org_description text NOT NULL DEFAULT 'Central digital workspace and operational command centre.',
  logo_url text NOT NULL DEFAULT './logo.svg',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  date_format text NOT NULL DEFAULT 'DD/MM/YYYY' CHECK (date_format IN ('DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY')),
  notifications_enabled boolean NOT NULL DEFAULT true,
  daily_report_reminder_hour integer NOT NULL DEFAULT 19 CHECK (daily_report_reminder_hour BETWEEN 0 AND 23),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_org_settings_updated_at ON public.org_settings;
CREATE TRIGGER trg_org_settings_updated_at
  BEFORE UPDATE ON public.org_settings
  FOR EACH ROW EXECUTE FUNCTION public.qentavo_set_updated_at();

INSERT INTO public.org_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 9. AI RATE LIMITING LOG (Tracks calls server-side via Edge Function to enforce free-tier limits)
CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_rate_limits_user_created ON public.ai_rate_limits(user_id, created_at DESC);
