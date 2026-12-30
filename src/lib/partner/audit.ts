import type { SupabaseClient } from '@supabase/supabase-js'

const SENSITIVE_KEY_RE =
  /secret|token|password|api_?key|authorization|signature|access_token|private_?key|credential/i
const SAFE_METRIC_KEYS = new Set([
  'total_tokens',
  'prompt_tokens',
  'completion_tokens',
  'tokens_used',
])
const MAX_STRING_LEN = 500
const MAX_DEPTH = 4

export interface PartnerAuditEventInput {
  partnerSource: string
  action: string
  targetType?: string
  targetId?: string | null
  externalMerchantId?: string | null
  accountId?: string | null
  actor?: string | null
  method?: string | null
  path?: string | null
  statusCode?: number | null
  summary?: string | null
  metadata?: Record<string, unknown> | null
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return '[truncated]'
  if (value == null || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (typeof value === 'string') {
    return value.length > MAX_STRING_LEN
      ? `${value.slice(0, MAX_STRING_LEN)}…`
      : value
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeValue(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!SAFE_METRIC_KEYS.has(k.toLowerCase()) && SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]'
      } else {
        out[k] = sanitizeValue(v, depth + 1)
      }
    }
    return out
  }
  return String(value)
}

/**
 * Recursively redacts secret-bearing keys and caps oversized strings/arrays
 * before persisting partner audit metadata to `platform_activity_logs`.
 */
export function sanitizeAuditMetadata(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  return sanitizeValue(raw, 0) as Record<string, unknown>
}

/**
 * Persist an immutable partner API audit event in `platform_activity_logs`
 * (reusing the existing table so zero pending migration is required).
 *
 * Strictly best-effort: never throws and safely handles partial Supabase
 * mocks in unit tests.
 */
export async function logPartnerAuditEvent(
  db: SupabaseClient | unknown,
  input: PartnerAuditEventInput,
): Promise<void> {
  try {
    const client = db as { from?: (table: string) => { insert?: (row: unknown) => Promise<{ error?: unknown }> } }
    if (!client || typeof client.from !== 'function') return
    const table = client.from('platform_activity_logs')
    if (!table || typeof table.insert !== 'function') return

    const normalizedAction = input.action.startsWith('partner.')
      ? input.action
      : `partner.${input.action}`

    const metadata = sanitizeAuditMetadata({
      partner_source: input.partnerSource,
      external_merchant_id: input.externalMerchantId ?? null,
      account_id: input.accountId ?? null,
      method: input.method ?? null,
      path: input.path ?? null,
      status_code: input.statusCode ?? 200,
      summary: input.summary ?? null,
      ...(input.metadata ?? {}),
    })

    const result = await table.insert({
      admin_user_id: null,
      admin_email: input.actor?.trim() || `partner:${input.partnerSource}`,
      action: normalizedAction,
      target_type: input.targetType ?? 'partner_merchant',
      target_id: input.targetId ?? input.externalMerchantId ?? input.accountId ?? null,
      metadata,
    })

    if (result && result.error) {
      console.warn('[partner-audit] insert failed:', result.error)
    }
  } catch (err) {
    console.warn('[partner-audit] skipped:', err)
  }
}
