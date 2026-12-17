import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  hashPartnerToken,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { getSiteUrl } from '@/lib/brand'

const ONBOARDING_TTL_SECONDS = 1800 // 30 minutes

function sanitizeReturnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

/**
 * POST /api/partner/v1/merchants/[id]/embedded-signup
 *
 * Generates a hosted Meta WhatsApp Embedded Signup URL for a BALLX merchant.
 * Supports opening directly from Dokan so merchants connect their WhatsApp
 * number (including WhatsApp Business App Coexistence mode) in a few clicks.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => ({}))) as {
    return_url?: string
    coexistence_default?: boolean
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  if (account.partner_status !== 'active') {
    return NextResponse.json(
      { error: 'Workspace must be active to connect WhatsApp.' },
      { status: 403 },
    )
  }

  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashPartnerToken(rawToken)
  const returnUrl = sanitizeReturnUrl(body.return_url)
  const coexistenceDefault = body.coexistence_default !== false
  const expiresAt = new Date(
    Date.now() + ONBOARDING_TTL_SECONDS * 1000,
  ).toISOString()

  const { error } = await db.from('partner_onboarding_tokens').insert({
    account_id: account.id,
    partner_source: auth.partnerSource,
    token_hash: tokenHash,
    return_url: returnUrl,
    coexistence_default: coexistenceDefault,
    expires_at: expiresAt,
  })

  if (error) {
    return NextResponse.json(
      { error: 'Failed to issue WhatsApp onboarding link.' },
      { status: 500 },
    )
  }

  const url = `${getSiteUrl()}/connect/whatsapp?token=${encodeURIComponent(rawToken)}`
  return NextResponse.json({
    url,
    expires_at: expiresAt,
    coexistence_default: coexistenceDefault,
  })
}
