import { createHash, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

export const PARTNER_SOURCE_BALLX = 'ballx' as const
export const PLATFORM_MANAGED_KEY_MARKER = '__PLATFORM_MANAGED__'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PartnerAuthResult =
  | { ok: true; partnerSource: string }
  | { ok: false; response: NextResponse }

function constantTimeMatch(presented: string, expected: string): boolean {
  const a = Buffer.from(presented)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/**
 * Extract Partner API Key from `X-Partner-Api-Key` or `Authorization: Bearer ...`
 * and validate it in constant time against `BALLX_PARTNER_API_KEY`.
 */
export function authenticatePartnerRequest(
  request: Request,
): PartnerAuthResult {
  const configuredKey = process.env.BALLX_PARTNER_API_KEY?.trim()
  if (!configuredKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Partner API is not configured on this server.' },
        { status: 503 },
      ),
    }
  }

  const headerKey = request.headers.get('x-partner-api-key')?.trim() ?? ''
  const authHeader = request.headers.get('authorization')?.trim() ?? ''
  const bearerKey = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const presented = headerKey || bearerKey

  if (!presented || !constantTimeMatch(presented, configuredKey)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid or missing partner API key.' },
        { status: 401 },
      ),
    }
  }

  return { ok: true, partnerSource: PARTNER_SOURCE_BALLX }
}

/** SHA-256 hex hash used to store one-time SSO & onboarding tokens safely. */
export function hashPartnerToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex')
}

export interface PartnerAccountRow {
  id: string
  name: string
  owner_user_id: string
  partner_source: string | null
  external_merchant_id: string | null
  partner_plan: string | null
  partner_status: 'active' | 'suspended' | 'canceled'
  ai_monthly_reply_limit: number | null
  ai_monthly_replies_used: number
  ai_extra_credits: number
  ai_quota_period_start: string
  use_platform_ai: boolean
  locale: string
  partner_config: Record<string, unknown>
}

const PARTNER_ACCOUNT_COLS =
  'id, name, owner_user_id, partner_source, external_merchant_id, partner_plan, partner_status, ai_monthly_reply_limit, ai_monthly_replies_used, ai_extra_credits, ai_quota_period_start, use_platform_ai, locale, partner_config'

/**
 * Resolve a partner merchant workspace by either `external_merchant_id` OR
 * WatBot `account.id` (when scoped to `partnerSource`), preventing cross-partner
 * or core-WatBot workspace access.
 */
export async function resolvePartnerAccount(
  db: SupabaseClient,
  partnerSource: string,
  merchantIdentifier: string,
): Promise<PartnerAccountRow | null> {
  const idOrExternal = merchantIdentifier.trim()
  if (!idOrExternal) return null

  const { data: byExternal, error: extErr } = await db
    .from('accounts')
    .select(PARTNER_ACCOUNT_COLS)
    .eq('partner_source', partnerSource)
    .eq('external_merchant_id', idOrExternal)
    .maybeSingle()

  if (!extErr && byExternal) {
    return byExternal as PartnerAccountRow
  }

  if (UUID_RE.test(idOrExternal)) {
    const { data: byUuid, error: uuidErr } = await db
      .from('accounts')
      .select(PARTNER_ACCOUNT_COLS)
      .eq('partner_source', partnerSource)
      .eq('id', idOrExternal)
      .maybeSingle()

    if (!uuidErr && byUuid) {
      return byUuid as PartnerAccountRow
    }
  }

  return null
}

/**
 * Idempotency helper backed by `partner_idempotency_keys`.
 * Replays stored `(status_code, response_body)` when the caller sends the same
 * `Idempotency-Key` header for the same `(partnerSource, endpoint)`.
 */
export async function executePartnerIdempotent(
  db: SupabaseClient,
  args: {
    partnerSource: string
    idempotencyKey: string | null
    endpoint: string
  },
  fn: () => Promise<{ status: number; body: Record<string, unknown> }>,
): Promise<NextResponse> {
  const key = args.idempotencyKey?.trim()
  if (key) {
    const { data: existing } = await db
      .from('partner_idempotency_keys')
      .select('status_code, response_body')
      .eq('partner_source', args.partnerSource)
      .eq('idempotency_key', key)
      .eq('endpoint', args.endpoint)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        (existing.response_body ?? {}) as Record<string, unknown>,
        {
          status: existing.status_code,
          headers: { 'X-Idempotent-Replay': 'true' },
        },
      )
    }
  }

  const result = await fn()

  if (key && result.status < 500) {
    await db
      .from('partner_idempotency_keys')
      .upsert(
        {
          partner_source: args.partnerSource,
          idempotency_key: key,
          endpoint: args.endpoint,
          status_code: result.status,
          response_body: result.body,
        },
        {
          onConflict: 'partner_source,idempotency_key,endpoint',
          ignoreDuplicates: true,
        },
      )
      .then(() => undefined, () => undefined)
  }

  return NextResponse.json(result.body, { status: result.status })
}
