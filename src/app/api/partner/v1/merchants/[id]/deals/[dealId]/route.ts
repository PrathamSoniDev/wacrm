import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string; dealId: string }> }

const VALID_CURRENCIES = new Set(['BRL', 'USD', 'INR', 'EUR'])
const VALID_STATUSES = new Set(['open', 'won', 'lost'])

export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, dealId } = await params
  const body = (await request.json().catch(() => null)) as {
    title?: unknown
    stage_id?: unknown
    contact_id?: unknown
    assigned_to?: unknown
    value?: unknown
    currency?: unknown
    expected_close_date?: unknown
    notes?: unknown
    status?: unknown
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
    action: 'partner.deal.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified CRM deal (PATCH)',
  })

  const { data: existing } = await db
    .from('deals')
    .select('id, pipeline_id, status')
    .eq('id', dealId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Deal not found.' }, { status: 404 })
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim().slice(0, 140)
  }

  if (typeof body.stage_id === 'string' && body.stage_id.trim()) {
    const stageId = body.stage_id.trim()
    const { data: stage } = await db
      .from('pipeline_stages')
      .select('id, name')
      .eq('id', stageId)
      .eq('pipeline_id', existing.pipeline_id)
      .maybeSingle()
    if (!stage) {
      return NextResponse.json({ error: 'stage_id does not belong to this pipeline.' }, { status: 400 })
    }
    patch.stage_id = stage.id
    if (body.status === undefined && String(stage.name).trim().toLowerCase() === 'won') {
      patch.status = 'won'
    }
  }

  if (body.contact_id === null || body.contact_id === '') {
    patch.contact_id = null
  } else if (typeof body.contact_id === 'string') {
    const { data: contact } = await db
      .from('contacts')
      .select('id')
      .eq('id', body.contact_id.trim())
      .eq('account_id', account.id)
      .maybeSingle()
    if (contact) patch.contact_id = contact.id
  }

  if (body.assigned_to === null || body.assigned_to === '') {
    patch.assigned_to = null
  } else if (typeof body.assigned_to === 'string') {
    const { data: member } = await db
      .from('profiles')
      .select('user_id')
      .eq('user_id', body.assigned_to.trim())
      .eq('account_id', account.id)
      .maybeSingle()
    if (member) patch.assigned_to = member.user_id
  }

  if (body.value !== undefined) {
    const rawVal = typeof body.value === 'number' ? body.value : Number.parseFloat(String(body.value))
    if (Number.isFinite(rawVal) && rawVal >= 0) patch.value = rawVal
  }

  if (typeof body.currency === 'string' && VALID_CURRENCIES.has(body.currency.trim().toUpperCase())) {
    patch.currency = body.currency.trim().toUpperCase()
  }

  if (body.expected_close_date === null || body.expected_close_date === '') {
    patch.expected_close_date = null
  } else if (
    typeof body.expected_close_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.expected_close_date.trim())
  ) {
    patch.expected_close_date = body.expected_close_date.trim()
  }

  if (body.notes === null) {
    patch.notes = null
  } else if (typeof body.notes === 'string') {
    patch.notes = body.notes.trim().slice(0, 4000) || null
  }

  if (typeof body.status === 'string' && VALID_STATUSES.has(body.status.trim().toLowerCase())) {
    patch.status = body.status.trim().toLowerCase()
  }

  const { data: updated, error } = await db
    .from('deals')
    .update(patch)
    .eq('id', dealId)
    .eq('account_id', account.id)
    .select(
      'id, pipeline_id, stage_id, contact_id, assigned_to, title, value, currency, expected_close_date, notes, status, created_at, updated_at, contact:contacts(id, name, phone, email), assignee:profiles!deals_assigned_to_fkey(user_id, full_name)',
    )
    .single()

  if (error || !updated) {
    return NextResponse.json({ error: 'Failed to update deal.' }, { status: 500 })
  }

  return NextResponse.json({ deal: updated })
}

export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, dealId } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.deal.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified CRM deal (DELETE)',
  })

  const { error } = await db
    .from('deals')
    .delete()
    .eq('id', dealId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete deal.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, id: dealId })
}
