import { after, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import {
  BroadcastError,
  createBroadcast,
  deliverBroadcast,
} from '@/lib/whatsapp/broadcast-core'

export const maxDuration = 60

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/broadcasts
 * Lists recent broadcast campaigns for inside-BALLX Campaigns tab.
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('broadcasts')
    .select(
      'id, name, template_name, template_language, status, total_recipients, sent_count, delivered_count, read_count, failed_count, created_at',
    )
    .eq('account_id', account.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    return NextResponse.json(
      { error: 'Failed to list broadcasts.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ broadcasts: data ?? [] })
}

/**
 * POST /api/partner/v1/merchants/[id]/broadcasts
 * Creates and dispatches a template broadcast campaign directly from BALLX.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    name?: unknown
    template_name?: unknown
    template_language?: unknown
    recipients?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.broadcast.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed WhatsApp broadcast (POST)',
  })
  if (account.partner_status !== 'active') {
    return NextResponse.json(
      { error: 'Active subscription required to send broadcasts.' },
      { status: 403 },
    )
  }

  const templateName =
    typeof body.template_name === 'string' ? body.template_name.trim() : ''
  const rawRecipients = Array.isArray(body.recipients) ? body.recipients : []
  const recipients = rawRecipients.map((r) => {
    const rec = r as { to?: unknown; params?: unknown }
    return {
      to: typeof rec?.to === 'string' ? rec.to : '',
      params: Array.isArray(rec?.params) ? rec.params.map(String) : undefined,
    }
  })

  try {
    const plan = await createBroadcast(db, account.id, account.owner_user_id, {
      name: typeof body.name === 'string' ? body.name.trim() : null,
      templateName,
      templateLanguage:
        typeof body.template_language === 'string'
          ? body.template_language.trim()
          : 'pt_BR',
      recipients,
    })

    after(() => deliverBroadcast(db, plan))

    return NextResponse.json(
      {
        broadcast_id: plan.broadcastId,
        status: 'sending',
        total_recipients: plan.planned.length,
        rejected: plan.rejected,
        duplicates: plan.duplicates,
      },
      { status: 202 },
    )
  } catch (err) {
    if (err instanceof BroadcastError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status },
      )
    }
    return NextResponse.json(
      { error: 'Failed to launch broadcast.' },
      { status: 500 },
    )
  }
}

/**
 * DELETE /api/partner/v1/merchants/[id]/broadcasts?broadcast_id=...
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let broadcastId = url.searchParams.get('broadcast_id')?.trim() ?? ''
  if (!broadcastId) {
    const body = (await request.json().catch(() => null)) as { broadcast_id?: unknown } | null
    broadcastId = typeof body?.broadcast_id === 'string' ? body.broadcast_id.trim() : ''
  }
  if (!broadcastId) {
    return NextResponse.json({ error: 'broadcast_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.broadcast.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed WhatsApp broadcast (DELETE)',
  })

  const { data: existing } = await db
    .from('broadcasts')
    .select('id, status')
    .eq('id', broadcastId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Broadcast not found.' }, { status: 404 })
  }
  if (existing.status === 'sending') {
    return NextResponse.json(
      { error: 'Cannot delete a broadcast while it is actively sending.' },
      { status: 409 },
    )
  }

  const { error } = await db
    .from('broadcasts')
    .delete()
    .eq('id', broadcastId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete broadcast.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, broadcast_id: broadcastId })
}
