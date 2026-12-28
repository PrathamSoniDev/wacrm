import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

const ALLOWED_STATUSES = new Set(['active', 'suspended', 'canceled'])

/**
 * PATCH /api/partner/v1/merchants/[id]/status
 *
 * Suspend, reactivate, or cancel a partner merchant workspace without
 * deleting any customer conversations, leads, or configuration.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  let body: { status?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const nextStatus = typeof body.status === 'string' ? body.status.trim() : ''
  if (!ALLOWED_STATUSES.has(nextStatus)) {
    return NextResponse.json(
      { error: "status must be 'active', 'suspended', or 'canceled'." },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { error } = await db
    .from('accounts')
    .update({ partner_status: nextStatus })
    .eq('id', account.id)

  if (error) {
    return NextResponse.json(
      { error: 'Failed to update merchant status.' },
      { status: 500 },
    )
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.merchant.status_updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: `/api/partner/v1/merchants/${id}/status`,
    statusCode: 200,
    summary: `Changed status from ${account.partner_status} to ${nextStatus}`,
    metadata: { previous_status: account.partner_status, next_status: nextStatus },
  })

  return NextResponse.json({
    account_id: account.id,
    external_merchant_id: account.external_merchant_id,
    status: nextStatus,
  })
}
