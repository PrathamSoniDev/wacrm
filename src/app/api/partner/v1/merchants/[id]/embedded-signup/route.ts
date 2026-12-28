import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { issuePartnerOnboardingLink } from '@/lib/partner/provision-merchant'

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

  const link = await issuePartnerOnboardingLink(db, {
    accountId: account.id,
    partnerSource: auth.partnerSource,
    returnUrl: body.return_url,
    coexistenceDefault: body.coexistence_default,
  })
  if (!link.ok) {
    return NextResponse.json({ error: link.error }, { status: 500 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.whatsapp.embedded_signup_started',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: `/api/partner/v1/merchants/${id}/embedded-signup`,
    statusCode: 200,
    summary: 'Generated Meta Embedded Signup onboarding link',
    metadata: { coexistence_default: link.coexistence_default },
  })

  return NextResponse.json({
    url: link.url,
    expires_at: link.expires_at,
    coexistence_default: link.coexistence_default,
  })
}
