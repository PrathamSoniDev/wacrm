import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { issuePartnerSsoSession } from '@/lib/partner/provision-merchant'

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

  const sso = await issuePartnerSsoSession(db, {
    accountId: account.id,
    userId: account.owner_user_id,
    redirectPath: body.redirect_path,
  })
  if (!sso.ok) {
    return NextResponse.json({ error: sso.error }, { status: 500 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.merchant.sso_created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: `/api/partner/v1/merchants/${id}/sso`,
    statusCode: 200,
    summary: `Issued SSO link to ${sso.redirect_path}`,
    metadata: { redirect_path: sso.redirect_path },
  })

  return NextResponse.json({
    url: sso.url,
    expires_at: sso.expires_at,
    redirect_path: sso.redirect_path,
  })
}
