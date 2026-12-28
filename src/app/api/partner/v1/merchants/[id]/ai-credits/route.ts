import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

/**
 * POST /api/partner/v1/merchants/[id]/ai-credits
 *
 * Grant extra AI reply credits (Add-on packs / Welcome packs).
 * Idempotent on `(partner_source, order_id)`. Credits are valid for the
 * current calendar month and do not roll over.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  let body: {
    credits?: number
    order_id?: string
    pack_type?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const credits =
    typeof body.credits === 'number' && Number.isFinite(body.credits)
      ? Math.floor(body.credits)
      : 0
  const orderId =
    typeof body.order_id === 'string' ? body.order_id.trim() : ''
  const packType =
    typeof body.pack_type === 'string' ? body.pack_type.trim() : 'addon'

  if (credits <= 0 || !orderId) {
    return NextResponse.json(
      { error: 'Positive integer credits and order_id are required.' },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  // Check if this order_id was already applied
  const { data: existingGrant } = await db
    .from('partner_ai_credit_grants')
    .select('id, credits, expires_at')
    .eq('partner_source', auth.partnerSource)
    .eq('order_id', orderId)
    .maybeSingle()

  if (existingGrant) {
    return NextResponse.json({
      applied: false,
      idempotent_replay: true,
      account_id: account.id,
      order_id: orderId,
      credits: existingGrant.credits,
      expires_at: existingGrant.expires_at,
      ai_extra_credits: account.ai_extra_credits,
    })
  }

  const now = new Date()
  const monthEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0),
  )

  const { error: grantErr } = await db
    .from('partner_ai_credit_grants')
    .insert({
      account_id: account.id,
      partner_source: auth.partnerSource,
      order_id: orderId,
      credits,
      pack_type: packType,
      expires_at: monthEnd.toISOString(),
    })

  if (grantErr) {
    return NextResponse.json(
      { error: 'Failed to record AI credit grant.' },
      { status: 500 },
    )
  }

  const nextExtra = (account.ai_extra_credits ?? 0) + credits
  const { error: updateErr } = await db
    .from('accounts')
    .update({
      ai_extra_credits: nextExtra,
      ai_exhausted_notified_at: null,
    })
    .eq('id', account.id)

  if (updateErr) {
    return NextResponse.json(
      { error: 'Failed to update merchant credit balance.' },
      { status: 500 },
    )
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.ai_credits.granted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: `/api/partner/v1/merchants/${id}/ai-credits`,
    statusCode: 201,
    summary: `Granted ${credits} AI credits (order ${orderId})`,
    metadata: { order_id: orderId, credits_added: credits, pack_type: packType, ai_extra_credits: nextExtra },
  })

  return NextResponse.json(
    {
      applied: true,
      account_id: account.id,
      order_id: orderId,
      credits_added: credits,
      ai_extra_credits: nextExtra,
      expires_at: monthEnd.toISOString(),
    },
    { status: 201 },
  )
}
