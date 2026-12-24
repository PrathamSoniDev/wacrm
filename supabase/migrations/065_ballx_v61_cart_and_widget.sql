-- ============================================================
-- 065_ballx_v61_cart_and_widget.sql
-- BALLX WatBot Connect v6.1.0:
--   1. Service-role cart code store for BALLX Carrinho Bot 1.1.0
--      (step-by-step conversational cart built item by item in chat).
--   2. Expression index for fast public widget key lookups (Function 3).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.partner_cart_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  session_key TEXT NOT NULL,
  vendor_id INTEGER NOT NULL,
  cart_code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT partner_cart_sessions_unique UNIQUE (account_id, session_key, vendor_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_cart_sessions_expiry
  ON public.partner_cart_sessions (expires_at);

ALTER TABLE public.partner_cart_sessions ENABLE ROW LEVEL SECURITY;
-- Intentionally zero public policies: service-role only.

CREATE INDEX IF NOT EXISTS idx_accounts_partner_external_widget_key
  ON public.accounts (partner_source, (partner_config->>'external_widget_key'))
  WHERE partner_config ? 'external_widget_key';
