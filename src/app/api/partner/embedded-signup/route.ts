import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { hashPartnerToken } from '@/lib/partner/auth'
import {
  completeEmbeddedSignupForAccount,
  EmbeddedSignupError,
  getEmbeddedSignupPublicConfig,
} from '@/lib/whatsapp/embedded-signup'
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit'

interface OnboardingTokenRow {
  id: string
  account_id: string
  partner_source: string
  return_url: string | null
  coexistence_default: boolean
  expires_at: string
  consumed_at: string | null
}

async function loadValidOnboardingToken(rawToken: string): Promise<
  | { ok: true; row: OnboardingTokenRow; businessName: string; ownerUserId: string }
  | { ok: false; status: number; error: string }
> {
  const token = rawToken.trim()
  if (!token) {
    return { ok: false, status: 400, error: 'Missing onboarding token.' }
  }

  const db = supabaseAdmin()
  const tokenHash = hashPartnerToken(token)
  const { data: row } = await db
    .from('partner_onboarding_tokens')
    .select(
      'id, account_id, partner_source, return_url, coexistence_default, expires_at, consumed_at',
    )
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (!row) {
    return { ok: false, status: 404, error: 'Invalid onboarding link.' }
  }
  if (row.consumed_at) {
    return {
      ok: false,
      status: 410,
      error: 'This WhatsApp connection link has already been used.',
    }
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    return {
      ok: false,
      status: 410,
      error: 'This WhatsApp connection link has expired. Please request a new one from your dashboard.',
    }
  }

  const { data: acct } = await db
    .from('accounts')
    .select('name, owner_user_id, partner_status')
    .eq('id', row.account_id)
    .maybeSingle()

  if (!acct || acct.partner_status !== 'active') {
    return {
      ok: false,
      status: 403,
      error: 'Workspace is inactive or unavailable.',
    }
  }

  return {
    ok: true,
    row: row as OnboardingTokenRow,
    businessName: (acct.name as string) || 'WatBot Workspace',
    ownerUserId: acct.owner_user_id as string,
  }
}

/**
 * GET /api/partner/embedded-signup?token=...
 *
 * Public token-authenticated endpoint powering `/connect/whatsapp` for
 * BALLX merchants connecting their WhatsApp Business number.
 */
export async function GET(request: Request) {
  const rl = checkRateLimit(
    `partner-onboard-peek:${getClientIp(request)}`,
    RATE_LIMITS.invitationPeek,
  )
  if (!rl.success) return rateLimitResponse(rl)

  const url = new URL(request.url)
  const rawToken = url.searchParams.get('token') ?? ''
  const check = await loadValidOnboardingToken(rawToken)
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status })
  }

  const cfg = getEmbeddedSignupPublicConfig()
  return NextResponse.json({
    valid: true,
    partner: check.row.partner_source,
    business_name: check.businessName,
    coexistence_default: check.row.coexistence_default,
    return_url: check.row.return_url,
    enabled: cfg.enabled,
    app_id: cfg.appId,
    config_id: cfg.configId,
    sdk_version: cfg.sdkVersion,
    hosted_url: cfg.hostedUrl,
  })
}

/**
 * POST /api/partner/embedded-signup
 *
 * Completes Meta WhatsApp Embedded Signup using a valid BALLX onboarding token.
 * Marks the token consumed only once connection succeeds so transient popup
 * cancellations can be retried within the link expiry window.
 */
export async function POST(request: Request) {
  const rl = checkRateLimit(
    `partner-onboard-post:${getClientIp(request)}`,
    RATE_LIMITS.invitationRedeem,
  )
  if (!rl.success) return rateLimitResponse(rl)

  let body: {
    token?: string
    code?: string
    waba_id?: string | null
    phone_number_id?: string | null
    coexistence?: boolean
    pin?: string | null
    redirect_uri?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const check = await loadValidOnboardingToken(body.token ?? '')
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status })
  }

  const db = supabaseAdmin()
  try {
    const coexistence =
      typeof body.coexistence === 'boolean'
        ? body.coexistence
        : check.row.coexistence_default

    const result = await completeEmbeddedSignupForAccount({
      db,
      accountId: check.row.account_id,
      actorUserId: check.ownerUserId,
      code: body.code ?? '',
      wabaId: body.waba_id ?? null,
      phoneNumberId: body.phone_number_id ?? null,
      coexistence,
      pin: body.pin ?? null,
      redirectUri: body.redirect_uri,
    })

    if (result.saved) {
      await db
        .from('partner_onboarding_tokens')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', check.row.id)

      void logPartnerAuditEvent(db, {
        partnerSource: 'ballx',
        action: 'partner.whatsapp.embedded_signup_completed',
        accountId: check.row.account_id,
        method: 'POST',
        path: '/api/partner/embedded-signup',
        statusCode: 200,
        summary: 'Completed Meta Embedded Signup connection',
        metadata: { coexistence },
      })
    }

    return NextResponse.json({
      ...result,
      return_url: check.row.return_url,
    })
  } catch (error) {
    if (error instanceof EmbeddedSignupError) {
      return NextResponse.json(
        { error: error.message, code: error.code, meta: error.meta ?? null },
        { status: error.status },
      )
    }
    console.error('Error in POST /api/partner/embedded-signup:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}
