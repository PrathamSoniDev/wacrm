-- ============================================================
-- 067_ballx_v72_ai_and_controls.sql
--
-- Relaxes `ai_configs_auto_reply_max_per_conversation_check` from
-- `BETWEEN 1 AND 20` to `BETWEEN 0 AND 10000` (where `0` means
-- unlimited per-conversation AI replies for sales chats).
-- Safe & idempotent to run multiple times.
-- ============================================================

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_auto_reply_max_per_conversation_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_auto_reply_max_per_conversation_check
  CHECK (auto_reply_max_per_conversation BETWEEN 0 AND 10000);
