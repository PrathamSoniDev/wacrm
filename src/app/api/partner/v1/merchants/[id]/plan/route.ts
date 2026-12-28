import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

/**
 * PATCH /api/partner/v1/merchants/[id]/plan
 *
 * Update plan tier, monthly included AI reply limit, or partner config flags.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  let body: {
    plan?: string
    ai_monthly_reply_limit?: number | null
    partner_config?: Record<string, unknown>
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const updates: Record<string, unknown> = {}
  if (typeof body.plan === 'string' && body.plan.trim()) {
    updates.partner_plan = body.plan.trim()
  }
  if (body.ai_monthly_reply_limit === null) {
    updates.ai_monthly_reply_limit = null
  } else if (
    typeof body.ai_monthly_reply_limit === 'number' &&
    Number.isFinite(body.ai_monthly_reply_limit) &&
    body.ai_monthly_reply_limit >= 0
  ) {
    updates.ai_monthly_reply_limit = Math.floor(body.ai_monthly_reply_limit)
  }
  if (body.partner_config && typeof body.partner_config === 'object') {
    updates.partner_config = {
      ...(account.partner_config ?? {}),
      ...body.partner_config,
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'No valid plan update fields provided.' },
      { status: 400 },
    )
  }

  const { data, error } = await db
    .from('accounts')
    .update(updates)
    .eq('id', account.id)
    .select(
      'id, external_merchant_id, partner_plan, ai_monthly_reply_limit, partner_config',
    )
    .single()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to update merchant plan.' },
      { status: 500 },
    )
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.merchant.plan_updated',
    externalMerchantId: data.external_merchant_id,
    accountId: data.id,
    method: 'PATCH',
    path: `/api/partner/v1/merchants/${id}/plan`,
    statusCode: 200,
    summary: `Updated plan to ${data.partner_plan}`,
    metadata: {
      previous_plan: account.partner_plan,
      next_plan: data.partner_plan,
      ai_monthly_reply_limit: data.ai_monthly_reply_limit,
    },
  })

  return NextResponse.json({
    account_id: data.id,
    external_merchant_id: data.external_merchant_id,
    plan: data.partner_plan,
    ai_monthly_reply_limit: data.ai_monthly_reply_limit,
    partner_config: data.partner_config,
  })
}
