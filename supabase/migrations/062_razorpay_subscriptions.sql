-- ============================================================
-- 062_razorpay_subscriptions.sql
--
-- Adds:
--   1. Subscription metadata columns on `accounts` tracking the annual
--      WatBot platform plan (INR 14,999 / year) and Razorpay payment refs.
--      Existing accounts default to 'active' for backward compatibility.
--   2. Server-only privilege protection on `accounts` so ordinary
--      authenticated callers cannot self-modify subscription or status
--      columns directly via Supabase PostgREST.
--   3. `subscription_orders` table storing Razorpay order / payment
--      records and idempotent signup verification state.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- 1. ACCOUNTS SUBSCRIPTION COLUMNS
-- ============================================================
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'annual',
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_amount_inr INTEGER NOT NULL DEFAULT 14999,
  ADD COLUMN IF NOT EXISTS subscription_currency TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS subscription_starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_subscription_status_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_subscription_status_check
  CHECK (subscription_status IN ('active', 'pending', 'expired', 'cancelled'));

CREATE INDEX IF NOT EXISTS idx_accounts_subscription_status
  ON accounts(subscription_status);

CREATE INDEX IF NOT EXISTS idx_accounts_subscription_ends_at
  ON accounts(subscription_ends_at)
  WHERE subscription_ends_at IS NOT NULL;

-- ============================================================
-- 2. PREVENT CLIENT-SIDE MUTATION OF ACCOUNT STATUS / BILLING
-- ============================================================
CREATE OR REPLACE FUNCTION public.enforce_account_subscription_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan
     OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
     OR NEW.subscription_amount_inr IS DISTINCT FROM OLD.subscription_amount_inr
     OR NEW.subscription_currency IS DISTINCT FROM OLD.subscription_currency
     OR NEW.subscription_starts_at IS DISTINCT FROM OLD.subscription_starts_at
     OR NEW.subscription_ends_at IS DISTINCT FROM OLD.subscription_ends_at
     OR NEW.razorpay_order_id IS DISTINCT FROM OLD.razorpay_order_id
     OR NEW.razorpay_payment_id IS DISTINCT FROM OLD.razorpay_payment_id
  THEN
    RAISE EXCEPTION
      'account status and subscription columns cannot be changed directly by authenticated users'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_account_subscription_columns() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_enforce_account_subscription_columns ON accounts;
CREATE TRIGGER trg_enforce_account_subscription_columns
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_account_subscription_columns();

-- ============================================================
-- 3. SUBSCRIPTION_ORDERS (Razorpay Orders + Verification)
-- ============================================================
CREATE TABLE IF NOT EXISTS subscription_orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  email             TEXT NOT NULL,
  full_name         TEXT NOT NULL,
  workspace_name    TEXT,
  plan_code         TEXT NOT NULL DEFAULT 'watbot_annual',
  billing_period    TEXT NOT NULL DEFAULT 'annual',
  amount_paise      INTEGER NOT NULL DEFAULT 1499900,
  currency          TEXT NOT NULL DEFAULT 'INR',
  status            TEXT NOT NULL DEFAULT 'created'
                      CHECK (status IN ('created', 'paid', 'account_created', 'failed', 'refunded')),
  account_id        UUID REFERENCES accounts(id) ON DELETE SET NULL,
  user_id           UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  period_start      TIMESTAMPTZ,
  period_end        TIMESTAMPTZ,
  paid_at           TIMESTAMPTZ,
  raw_metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_orders_email_created
  ON subscription_orders(email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscription_orders_account
  ON subscription_orders(account_id)
  WHERE account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subscription_orders_status
  ON subscription_orders(status, created_at DESC);

ALTER TABLE subscription_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_orders_select_account ON subscription_orders;
CREATE POLICY subscription_orders_select_account ON subscription_orders FOR SELECT
  USING (account_id IS NOT NULL AND is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON subscription_orders;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON subscription_orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 4. UPDATE redeem_invitation TO GUARD subscription_orders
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
    UNION ALL SELECT 1 FROM subscription_orders WHERE account_id = v_old_account_id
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
