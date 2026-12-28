import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

const VALID_CURRENCIES = new Set(['BRL', 'USD', 'INR', 'EUR'])
const VALID_STATUSES = new Set(['open', 'won', 'lost'])

export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const url = new URL(request.url)
  const pipelineId = url.searchParams.get('pipeline_id')?.trim() ?? ''

  let query = db
    .from('deals')
    .select(
      'id, pipeline_id, stage_id, contact_id, assigned_to, title, value, currency, expected_close_date, notes, status, created_at, updated_at, contact:contacts(id, name, phone, email), assignee:profiles!deals_assigned_to_fkey(user_id, full_name)',
    )
    .eq('account_id', account.id)
    .order('created_at', { ascending: false })
    .limit(200)

  if (pipelineId) {
    query = query.eq('pipeline_id', pipelineId)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: 'Failed to list deals.' }, { status: 500 })
  }

  return NextResponse.json({ deals: data ?? [] })
}

export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    title?: unknown
    pipeline_id?: unknown
    stage_id?: unknown
    contact_id?: unknown
    assigned_to?: unknown
    value?: unknown
    currency?: unknown
    expected_close_date?: unknown
    notes?: unknown
    status?: unknown
  } | null

  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 140) : ''
  const pipelineId = typeof body?.pipeline_id === 'string' ? body.pipeline_id.trim() : ''
  const stageId = typeof body?.stage_id === 'string' ? body.stage_id.trim() : ''

  if (!title || !pipelineId || !stageId) {
    return NextResponse.json(
      { error: 'title, pipeline_id, and stage_id are required.' },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.deal.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Created CRM deal (POST)',
  })

  // Verify pipeline & stage belong to account
  const [pipeRes, stageRes] = await Promise.all([
    db.from('pipelines').select('id').eq('id', pipelineId).eq('account_id', account.id).maybeSingle(),
    db.from('pipeline_stages').select('id').eq('id', stageId).eq('pipeline_id', pipelineId).maybeSingle(),
  ])
  if (!pipeRes.data || !stageRes.data) {
    return NextResponse.json(
      { error: 'Invalid pipeline_id or stage_id for this workspace.' },
      { status: 400 },
    )
  }

  let contactId: string | null = null
  if (typeof body?.contact_id === 'string' && body.contact_id.trim()) {
    const { data: contact } = await db
      .from('contacts')
      .select('id')
      .eq('id', body.contact_id.trim())
      .eq('account_id', account.id)
      .maybeSingle()
    if (!contact) {
      return NextResponse.json({ error: 'contact_id not found in this workspace.' }, { status: 400 })
    }
    contactId = contact.id
  }

  let assignedTo: string | null = null
  if (typeof body?.assigned_to === 'string' && body.assigned_to.trim()) {
    const { data: member } = await db
      .from('profiles')
      .select('user_id')
      .eq('user_id', body.assigned_to.trim())
      .eq('account_id', account.id)
      .maybeSingle()
    if (member) assignedTo = member.user_id
  }

  const rawValue = typeof body?.value === 'number' ? body.value : Number.parseFloat(String(body?.value ?? '0'))
  const value = Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0
  const rawCurr = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : 'BRL'
  const currency = VALID_CURRENCIES.has(rawCurr) ? rawCurr : 'BRL'
  const rawStatus = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : 'open'
  const status = VALID_STATUSES.has(rawStatus) ? rawStatus : 'open'
  const expectedCloseDate =
    typeof body?.expected_close_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.expected_close_date.trim())
      ? body.expected_close_date.trim()
      : null
  const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 4000) || null : null

  const auditUserId = await resolveAuditUserId(db, account.id)
  const { data: created, error } = await db
    .from('deals')
    .insert({
      account_id: account.id,
      user_id: auditUserId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      contact_id: contactId,
      assigned_to: assignedTo,
      title,
      value,
      currency,
      expected_close_date: expectedCloseDate,
      notes,
      status,
    })
    .select(
      'id, pipeline_id, stage_id, contact_id, assigned_to, title, value, currency, expected_close_date, notes, status, created_at, updated_at, contact:contacts(id, name, phone, email), assignee:profiles!deals_assigned_to_fkey(user_id, full_name)',
    )
    .single()

  if (error || !created) {
    console.error('[partner/deals POST] error:', error)
    return NextResponse.json({ error: 'Failed to create deal.' }, { status: 500 })
  }

  return NextResponse.json({ deal: created }, { status: 201 })
}
