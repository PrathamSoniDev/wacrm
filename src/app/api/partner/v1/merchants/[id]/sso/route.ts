import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  hashPartnerToken,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { getSiteUrl } from '@/lib/brand'

const DEFAULT_TTL_SECONDS = 300 // 5 minutes

function sanitizeRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/dashboard'
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/dashboard'
  }
  return trimmed
}

/**
 * POST /api/partner/v1/merchants/[id]/sso
 *
 * Generates a short-lived (5 minute), single-use auto-login URL so a
 * BALLX merchant can jump from Dokan directly into their WatBot workspace.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => ({}))) as {
    redirect_path?: string
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  if (account.partner_status === 'canceled') {
    return NextResponse.json(
      { error: 'Canceled workspace cannot create SSO sessions.' },
      { status: 403 },
    )
  }

  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashPartnerToken(rawToken)
  const redirectPath = sanitizeRedirectPath(body.redirect_path)
  const expiresAt = new Date(
    Date.now() + DEFAULT_TTL_SECONDS * 1000,
  ).toISOString()

  const { error } = await db.from('partner_sso_tokens').insert({
    account_id: account.id,
    user_id: account.owner_user_id,
    token_hash: tokenHash,
    redirect_path: redirectPath,
    expires_at: expiresAt,
  })

  if (error) {
    return NextResponse.json(
      { error: 'Failed to issue SSO token.' },
      { status: 500 },
    )
  }

  const url = `${getSiteUrl()}/auth/partner-sso?token=${encodeURIComponent(rawToken)}`
  return NextResponse.json({
    url,
    expires_at: expiresAt,
    redirect_path: redirectPath,
  })
}
