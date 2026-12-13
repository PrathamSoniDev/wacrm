-- ============================================================
-- 061_platform_admin_and_reports.sql
--
-- Adds:
--   1. Account & user suspension columns (`accounts.status`,
--      `profiles.is_suspended`) plus trigger protection so ordinary
--      authenticated callers cannot mutate suspension state.
--   2. WhatsApp webhook telemetry columns (`last_webhook_at`,
--      `last_webhook_error`).
--   3. `platform_admins` — dedicated platform-level Super Admin
--      registry, completely separate from workspace `account_role`.
--   4. `platform_settings` — singleton global brand/support/status row.
--   5. `platform_activity_logs` — server-only Super Admin audit log.
--   6. `monthly_report_preferences` & `monthly_report_history` —
--      Resend automated monthly reporting with DB-level idempotency.
--
-- Idempotent — safe to re-run. Uses gen_random_uuid().
-- ============================================================

-- ============================================================
-- 1. ACCOUNT & PROFILE SUSPENSION COLUMNS
-- ============================================================
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_status_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_status_check CHECK (status IN ('active', 'suspended'));

CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts(status);

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_is_suspended ON profiles(is_suspended)
  WHERE is_suspended = true;

-- Extend migration 055's privilege-column trigger so authenticated users
-- cannot unsuspend themselves or mutate suspension metadata.
CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION
      'profiles are created by the signup trigger; they cannot be inserted directly'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.account_role IS DISTINCT FROM OLD.account_role
     OR NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
  THEN
    RAISE EXCEPTION
      'privilege and suspension columns cannot be changed directly by authenticated users'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_profile_privilege_columns() OWNER TO postgres;

-- ============================================================
-- 2. WHATSAPP WEBHOOK TELEMETRY
-- ============================================================
ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS last_webhook_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_webhook_error TEXT;

-- ============================================================
-- 3. PLATFORM_ADMINS
-- ============================================================
CREATE TABLE IF NOT EXISTS platform_admins (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'super_admin'
               CHECK (role IN ('super_admin', 'support_admin')),
  is_active  BOOLEAN NOT NULL DEFAULT true,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_admins_active
  ON platform_admins(user_id)
  WHERE is_active = true;

ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;

-- Users may only inspect whether *they* have a platform_admins row.
-- All writes and cross-user reads happen strictly via service_role
-- after server-side Super Admin verification.
DROP POLICY IF EXISTS platform_admins_select_self ON platform_admins;
CREATE POLICY platform_admins_select_self ON platform_admins FOR SELECT
  USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS set_updated_at ON platform_admins;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON platform_admins
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 4. PLATFORM_SETTINGS (singleton row id = 'default')
-- ============================================================
CREATE TABLE IF NOT EXISTS platform_settings (
  id                          TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  platform_name               TEXT NOT NULL DEFAULT 'WatBot',
  brand_subtitle              TEXT NOT NULL DEFAULT 'By Sell Tech IND. Productions',
  brand_logo_url              TEXT DEFAULT '/brand/watbot-logo.png',
  primary_color               TEXT NOT NULL DEFAULT '#0F172A',
  accent_color                TEXT NOT NULL DEFAULT '#25D366',
  company_name                TEXT NOT NULL DEFAULT 'Sell Tech IND. Productions',
  official_website            TEXT NOT NULL DEFAULT 'https://selltechindproductions.in/',
  support_email               TEXT NOT NULL DEFAULT 'info@selltechindproductions.in',
  support_phone               TEXT NOT NULL DEFAULT '+91 8107734889',
  whatsapp_support_number     TEXT NOT NULL DEFAULT '918107734889',
  global_announcement         TEXT,
  global_announcement_enabled BOOLEAN NOT NULL DEFAULT false,
  maintenance_mode            BOOLEAN NOT NULL DEFAULT false,
  maintenance_message         TEXT,
  updated_by                  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_settings_select_all ON platform_settings;
CREATE POLICY platform_settings_select_all ON platform_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP TRIGGER IF EXISTS set_updated_at ON platform_settings;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 5. PLATFORM_ACTIVITY_LOGS (Super Admin audit trail)
-- ============================================================
CREATE TABLE IF NOT EXISTS platform_activity_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_email   TEXT,
  action        TEXT NOT NULL,
  target_type   TEXT NOT NULL,
  target_id     TEXT,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_activity_logs_created
  ON platform_activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_activity_logs_admin
  ON platform_activity_logs(admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_activity_logs_action
  ON platform_activity_logs(action, created_at DESC);

ALTER TABLE platform_activity_logs ENABLE ROW LEVEL SECURITY;
-- No client policies: readable and writable strictly via verified Super Admin APIs.

-- ============================================================
-- 6. MONTHLY_REPORT_PREFERENCES & MONTHLY_REPORT_HISTORY
-- ============================================================
CREATE TABLE IF NOT EXISTS monthly_report_preferences (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  enabled         BOOLEAN NOT NULL DEFAULT true,
  recipient_email TEXT,
  timezone        TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  updated_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_monthly_report_preferences_enabled
  ON monthly_report_preferences(account_id)
  WHERE enabled = true;

ALTER TABLE monthly_report_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS monthly_report_preferences_select ON monthly_report_preferences;
CREATE POLICY monthly_report_preferences_select ON monthly_report_preferences FOR SELECT
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS monthly_report_preferences_insert ON monthly_report_preferences;
CREATE POLICY monthly_report_preferences_insert ON monthly_report_preferences FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS monthly_report_preferences_update ON monthly_report_preferences;
CREATE POLICY monthly_report_preferences_update ON monthly_report_preferences FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON monthly_report_preferences;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON monthly_report_preferences
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS monthly_report_history (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  report_month      TEXT NOT NULL CHECK (report_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  period_start      TIMESTAMPTZ NOT NULL,
  period_end        TIMESTAMPTZ NOT NULL,
  recipient_email   TEXT NOT NULL,
  is_test           BOOLEAN NOT NULL DEFAULT false,
  status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'sent', 'delivered', 'bounced', 'failed')),
  resend_message_id TEXT,
  metrics_snapshot  JSONB,
  error_message     TEXT,
  attempt_count     INTEGER NOT NULL DEFAULT 1,
  triggered_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- DB-level idempotency: at most one scheduled (non-test) report per workspace per month.
CREATE UNIQUE INDEX IF NOT EXISTS idx_monthly_report_unique_scheduled
  ON monthly_report_history(account_id, report_month)
  WHERE is_test = false;

CREATE INDEX IF NOT EXISTS idx_monthly_report_history_account_created
  ON monthly_report_history(account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_monthly_report_history_resend_id
  ON monthly_report_history(resend_message_id)
  WHERE resend_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_monthly_report_history_status
  ON monthly_report_history(status, created_at DESC);

ALTER TABLE monthly_report_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS monthly_report_history_select ON monthly_report_history;
CREATE POLICY monthly_report_history_select ON monthly_report_history FOR SELECT
  USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON monthly_report_history;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON monthly_report_history
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 7. UPDATE redeem_invitation TO GUARD MONTHLY REPORT TABLES
-- ============================================================
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM monthly_report_preferences WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM monthly_report_history WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;

ALTER FUNCTION public.redeem_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
