import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { PLATFORM_MANAGED_KEY_MARKER } from '@/lib/partner/auth'
import type { AiConfig, AiProvider, GeminiThinkingLevel } from './types'

interface AiConfigRow {
  provider: AiProvider
  model: string
  base_url: string | null
  api_key: string
  system_prompt: string | null
  is_active: boolean
  auto_reply_enabled: boolean
  auto_reply_max_per_conversation: number
  handoff_agent_id: string | null
  embeddings_api_key: string | null
}

const CONFIG_COLUMNS =
  'provider, model, base_url, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key'

/**
 * Load and decrypt the account's AI config for *use* (draft or
 * auto-reply). Returns `null` when there's no row or the master switch
 * (`is_active`) is off — both mean "AI is not available", which callers
 * treat identically. Throws only if the stored key can't be decrypted
 * (mismatched `ENCRYPTION_KEY`), so that distinct failure surfaces
 * rather than looking like "not configured".
 *
 * Works with any client: pass the RLS-scoped SSR client from a
 * dashboard route, or the service-role admin client from the webhook.
 */
export async function loadAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {},
): Promise<AiConfig | null> {
  const { requireActive = true } = opts
  const { data, error } = await db
    .from('ai_configs')
    .select(CONFIG_COLUMNS)
    .eq('account_id', accountId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as AiConfigRow
  // The Playground passes requireActive:false so an admin can test the
  // agent before flipping the master switch on.
  if (requireActive && !row.is_active) return null
  // Defensive: the column is NOT NULL, but a partial write / manual DB
  // edit could leave it empty. If the workspace uses WatBot's managed
  // platform Gemini key (BALLX partner workspaces), resolve it from
  // PLATFORM_GEMINI_API_KEY without ever storing or exposing it in DB/UI.
  // Read account flags (platform AI key + partner_config AI overrides).
  interface AcctFlags {
    use_platform_ai?: boolean | null
    partner_status?: string | null
    partner_config?: Record<string, unknown> | null
  }
  let acct: AcctFlags | null = null
  try {
    const { data: acctData } = await db
      .from('accounts')
      .select('use_platform_ai, partner_status, partner_config')
      .eq('id', accountId)
      .maybeSingle()
    acct = (acctData as AcctFlags | null) ?? null
  } catch {
    acct = null
  }

  const partnerCfg =
    acct?.partner_config &&
    typeof acct.partner_config === 'object' &&
    !Array.isArray(acct.partner_config)
      ? acct.partner_config
      : {}

  let resolvedApiKey: string
  if (row.api_key === PLATFORM_MANAGED_KEY_MARKER) {
    const platformKey = process.env.PLATFORM_GEMINI_API_KEY?.trim()
    if (!acct?.use_platform_ai || acct.partner_status !== 'active' || !platformKey) {
      return null
    }
    resolvedApiKey = platformKey
  } else {
    if (!row.api_key) return null
    resolvedApiKey = decrypt(row.api_key)
  }

  // The embeddings key is optional and independent of the chat key —
  // a corrupt/undecryptable one should downgrade to lexical KB, not
  // take down draft/auto-reply, so decrypt failures are swallowed here.
  let embeddingsApiKey: string | null = null
  if (row.embeddings_api_key) {
    try {
      embeddingsApiKey = decrypt(row.embeddings_api_key)
    } catch {
      // Not silent — a rotated/mismatched ENCRYPTION_KEY here means
      // semantic search quietly stops working, so leave a breadcrumb.
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; semantic search is disabled until it is re-entered.`,
      )
      embeddingsApiKey = null
    }
  }
  // When semantic search is enabled via platform Gemini embeddings (1536-dim
  // gemini-embedding-001), reuse PLATFORM_GEMINI_API_KEY automatically.
  if (
    !embeddingsApiKey &&
    partnerCfg.ai_semantic_search_enabled === true &&
    process.env.PLATFORM_GEMINI_API_KEY?.trim()
  ) {
    embeddingsApiKey = process.env.PLATFORM_GEMINI_API_KEY.trim()
  }

  const rawThinking =
    typeof partnerCfg.ai_thinking_level === 'string'
      ? partnerCfg.ai_thinking_level.trim().toLowerCase()
      : ''
  const thinkingLevel: GeminiThinkingLevel | null =
    rawThinking === 'low' || rawThinking === 'medium' || rawThinking === 'high'
      ? rawThinking
      : null
  const faqFirstHandoff =
    typeof partnerCfg.ai_faq_first_handoff === 'boolean'
      ? partnerCfg.ai_faq_first_handoff
      : undefined
  const autoReplyMaxOverride =
    typeof partnerCfg.ai_auto_reply_max_override === 'number' &&
    Number.isFinite(partnerCfg.ai_auto_reply_max_override) &&
    partnerCfg.ai_auto_reply_max_override >= 0
      ? Math.floor(partnerCfg.ai_auto_reply_max_override)
      : undefined
  const locationContextEnabled =
    typeof partnerCfg.ai_location_context_enabled === 'boolean'
      ? partnerCfg.ai_location_context_enabled
      : undefined

  return {
    provider: row.provider,
    model: row.model,
    baseUrl: row.base_url,
    apiKey: resolvedApiKey,
    systemPrompt: row.system_prompt,
    isActive: row.is_active,
    autoReplyEnabled: row.auto_reply_enabled,
    autoReplyMaxPerConversation: row.auto_reply_max_per_conversation,
    handoffAgentId: row.handoff_agent_id,
    embeddingsApiKey,
    ...(thinkingLevel ? { thinkingLevel } : {}),
    ...(faqFirstHandoff !== undefined ? { faqFirstHandoff } : {}),
    ...(autoReplyMaxOverride !== undefined ? { autoReplyMaxOverride } : {}),
    ...(locationContextEnabled !== undefined ? { locationContextEnabled } : {}),
  }
}

/**
 * Load + decrypt just the embeddings key, independent of `is_active`.
 * Used by the knowledge-base ingest routes so the KB gets embedded (and
 * semantic search works) whenever an embeddings key is present, even if
 * the assistant's master switch is currently off.
 *
 * Returns `{ key, corrupt }`: `key` is null when there's no key OR it
 * can't be decrypted; `corrupt` distinguishes those cases so callers can
 * warn ("a key is set but unusable") rather than silently indexing
 * lexical-only and reporting success.
 */
export async function loadEmbeddingsKey(
  db: SupabaseClient,
  accountId: string,
): Promise<{ key: string | null; corrupt: boolean }> {
  const { data, error } = await db
    .from('ai_configs')
    .select('embeddings_api_key')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!error && data?.embeddings_api_key) {
    try {
      return { key: decrypt(data.embeddings_api_key), corrupt: false }
    } catch {
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`,
      )
      return { key: null, corrupt: true }
    }
  }

  try {
    const { data: acct } = await db
      .from('accounts')
      .select('partner_config')
      .eq('id', accountId)
      .maybeSingle()
    const cfg =
      acct?.partner_config &&
      typeof acct.partner_config === 'object' &&
      !Array.isArray(acct.partner_config)
        ? (acct.partner_config as Record<string, unknown>)
        : {}
    const platformKey = process.env.PLATFORM_GEMINI_API_KEY?.trim()
    if (cfg.ai_semantic_search_enabled === true && platformKey) {
      return { key: platformKey, corrupt: false }
    }
  } catch {
    // Fall through safely if accounts lookup is unavailable in minimal mocks.
  }

  return { key: null, corrupt: false }
}
