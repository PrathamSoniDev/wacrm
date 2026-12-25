-- ============================================================
-- 066_seven_day_free_trial.sql
--
-- Adds:
--   1. Explicit 7-day free trial columns on `accounts`:
--      `trial_started_at`, `trial_ends_at`.
--   2. Expands `accounts_subscription_status_check` to permit
--      `'trialing'`.
--   3. Protects trial columns inside
--      `enforce_account_subscription_columns()` trigger.
--   4. General expression index on `accounts` for fast public
--      website chat widget lookups across both core (`wb_pub_`)
--      and partner (`bxw_pub_`) keys.
--
-- Idempotent — safe to re-run.
-- ============================================================

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_subscription_status_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_subscription_status_check
  CHECK (subscription_status IN ('active', 'trialing', 'pending', 'expired', 'cancelled'));

CREATE INDEX IF NOT EXISTS idx_accounts_trial_ends_at
  ON accounts(trial_ends_at)
  WHERE trial_ends_at IS NOT NULL;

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
     OR NEW.trial_started_at IS DISTINCT FROM OLD.trial_started_at
     OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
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

CREATE INDEX IF NOT EXISTS idx_accounts_any_external_widget_key
  ON accounts ((partner_config->>'external_widget_key'))
  WHERE partner_config ? 'external_widget_key';
