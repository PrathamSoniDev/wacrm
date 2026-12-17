-- ============================================================
-- 064_ballx_partner_integration.sql
-- Track 1 (WatBot x BALLX Partner Platform Integration) +
-- Dual Meta WhatsApp Embedded Signup metadata.
-- ============================================================

-- ------------------------------------------------------------
-- 1. accounts partner columns & AI monthly quota tracking
-- ------------------------------------------------------------
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS partner_source TEXT,
  ADD COLUMN IF NOT EXISTS external_merchant_id TEXT,
  ADD COLUMN IF NOT EXISTS partner_plan TEXT,
  ADD COLUMN IF NOT EXISTS partner_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS ai_monthly_reply_limit INTEGER,
  ADD COLUMN IF NOT EXISTS ai_monthly_replies_used INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_extra_credits INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_quota_period_start TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', now()),
  ADD COLUMN IF NOT EXISTS ai_threshold_90_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ai_exhausted_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS use_platform_ai BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS partner_config JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_partner_status_check;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_partner_status_check
  CHECK (partner_status IN ('active', 'suspended', 'canceled'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_partner_external_id
  ON public.accounts (partner_source, external_merchant_id)
  WHERE partner_source IS NOT NULL AND external_merchant_id IS NOT NULL;

-- ------------------------------------------------------------
-- 2. whatsapp_config Embedded Signup & Coexistence metadata
-- ------------------------------------------------------------
ALTER TABLE public.whatsapp_config
  ADD COLUMN IF NOT EXISTS connection_method TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS coexistence_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS display_phone_number TEXT,
  ADD COLUMN IF NOT EXISTS verified_name TEXT;

ALTER TABLE public.whatsapp_config
  DROP CONSTRAINT IF EXISTS whatsapp_config_connection_method_check;

ALTER TABLE public.whatsapp_config
  ADD CONSTRAINT whatsapp_config_connection_method_check
  CHECK (connection_method IN ('manual', 'embedded_signup'));

-- ------------------------------------------------------------
-- 3. Service-role-only partner infrastructure tables
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_source TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_body JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT partner_idempotency_unique UNIQUE (partner_source, idempotency_key, endpoint)
);

CREATE TABLE IF NOT EXISTS public.partner_ai_credit_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  partner_source TEXT NOT NULL,
  order_id TEXT NOT NULL,
  credits INTEGER NOT NULL CHECK (credits > 0),
  pack_type TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT partner_credit_grant_unique UNIQUE (partner_source, order_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_ai_credit_grants_account
  ON public.partner_ai_credit_grants (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.partner_sso_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  redirect_path TEXT NOT NULL DEFAULT '/dashboard',
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_onboarding_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  partner_source TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  return_url TEXT,
  coexistence_default BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id TEXT NOT NULL UNIQUE,
  partner_source TEXT NOT NULL,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  payload JSONB NOT NULL,
  status_code INTEGER,
  success BOOLEAN NOT NULL DEFAULT FALSE,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_webhook_deliveries_account
  ON public.partner_webhook_deliveries (account_id, created_at DESC);

ALTER TABLE public.partner_idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_ai_credit_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_sso_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_onboarding_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_webhook_deliveries ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 4. Atomic monthly AI reply quota consumption RPC
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_partner_ai_reply(p_account_id UUID)
RETURNS TABLE (
  allowed BOOLEAN,
  reason TEXT,
  used INTEGER,
  total_limit INTEGER,
  crossed_90 BOOLEAN,
  just_exhausted BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acct public.accounts%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_month_start TIMESTAMPTZ := date_trunc('month', v_now);
  v_effective_limit INTEGER;
  v_new_used INTEGER;
  v_crossed_90 BOOLEAN := FALSE;
  v_just_exhausted BOOLEAN := FALSE;
BEGIN
  SELECT *
    INTO v_acct
    FROM public.accounts
   WHERE id = p_account_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'account_not_found'::TEXT, 0, 0, FALSE, FALSE;
    RETURN;
  END IF;

  IF v_acct.partner_status <> 'active' THEN
    RETURN QUERY SELECT FALSE, 'account_suspended'::TEXT,
      v_acct.ai_monthly_replies_used,
      COALESCE(v_acct.ai_monthly_reply_limit, 0) + COALESCE(v_acct.ai_extra_credits, 0),
      FALSE, FALSE;
    RETURN;
  END IF;

  -- Unlimited / BYO-key standard accounts
  IF v_acct.ai_monthly_reply_limit IS NULL THEN
    RETURN QUERY SELECT TRUE, 'unlimited'::TEXT, v_acct.ai_monthly_replies_used, 0, FALSE, FALSE;
    RETURN;
  END IF;

  -- Reset counters on calendar month rollover (extra credits do not roll over)
  IF v_acct.ai_quota_period_start < v_month_start THEN
    v_acct.ai_monthly_replies_used := 0;
    v_acct.ai_extra_credits := 0;
    v_acct.ai_quota_period_start := v_month_start;
    v_acct.ai_threshold_90_notified_at := NULL;
    v_acct.ai_exhausted_notified_at := NULL;

    UPDATE public.accounts
       SET ai_monthly_replies_used = 0,
           ai_extra_credits = 0,
           ai_quota_period_start = v_month_start,
           ai_threshold_90_notified_at = NULL,
           ai_exhausted_notified_at = NULL
     WHERE id = p_account_id;
  END IF;

  v_effective_limit := GREATEST(0, v_acct.ai_monthly_reply_limit + COALESCE(v_acct.ai_extra_credits, 0));

  IF v_acct.ai_monthly_replies_used >= v_effective_limit THEN
    IF v_acct.ai_exhausted_notified_at IS NULL THEN
      UPDATE public.accounts
         SET ai_exhausted_notified_at = v_now
       WHERE id = p_account_id;
      v_just_exhausted := TRUE;
    END IF;
    RETURN QUERY SELECT FALSE, 'quota_exhausted'::TEXT,
      v_acct.ai_monthly_replies_used, v_effective_limit, FALSE, v_just_exhausted;
    RETURN;
  END IF;

  v_new_used := v_acct.ai_monthly_replies_used + 1;

  IF v_effective_limit > 0
     AND (v_new_used * 100) >= (v_effective_limit * 90)
     AND v_acct.ai_threshold_90_notified_at IS NULL THEN
    v_crossed_90 := TRUE;
  END IF;

  IF v_new_used >= v_effective_limit AND v_acct.ai_exhausted_notified_at IS NULL THEN
    v_just_exhausted := TRUE;
  END IF;

  UPDATE public.accounts
     SET ai_monthly_replies_used = v_new_used,
         ai_threshold_90_notified_at = CASE
           WHEN v_crossed_90 THEN v_now
           ELSE ai_threshold_90_notified_at
         END,
         ai_exhausted_notified_at = CASE
           WHEN v_just_exhausted THEN v_now
           ELSE ai_exhausted_notified_at
         END
   WHERE id = p_account_id;

  RETURN QUERY SELECT TRUE, 'ok'::TEXT, v_new_used, v_effective_limit, v_crossed_90, v_just_exhausted;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_partner_ai_reply(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_partner_ai_reply(UUID) TO service_role;
