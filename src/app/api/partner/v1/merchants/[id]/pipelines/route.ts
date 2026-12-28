import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

const DEFAULT_STAGES = [
  { name: 'New Lead', color: '#3b82f6', position: 0 },
  { name: 'Qualified', color: '#eab308', position: 1 },
  { name: 'Proposal Sent', color: '#f97316', position: 2 },
  { name: 'Negotiation', color: '#8b5cf6', position: 3 },
  { name: 'Won', color: '#22c55e', position: 4 },
] as const

async function createPipelineWithStages(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  auditUserId: string,
  name: string,
) {
  const { data: pipeline, error } = await db
    .from('pipelines')
    .insert({
      account_id: accountId,
      user_id: auditUserId,
      name: name.slice(0, 100),
    })
    .select('id, name, created_at')
    .single()

  if (error || !pipeline) {
    throw error ?? new Error('Failed to create pipeline')
  }

  const stageRows = DEFAULT_STAGES.map((st) => ({
    account_id: accountId,
    pipeline_id: pipeline.id,
    name: st.name,
    color: st.color,
    position: st.position,
  }))
  const { data: stages } = await db
    .from('pipeline_stages')
    .insert(stageRows)
    .select('id, pipeline_id, name, color, position, created_at')
    .order('position', { ascending: true })

  return { pipeline, stages: stages ?? [] }
}

/**
 * GET /api/partner/v1/merchants/[id]/pipelines?pipeline_id=...
 *
 * Returns pipelines (auto-seeding "Sales Pipeline" with 5 WatBot stages if none exist),
 * stages, deals, team_members, and pipeline KPI analytics.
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

  let { data: pipelines } = await db
    .from('pipelines')
    .select('id, name, created_at')
    .eq('account_id', account.id)
    .order('created_at', { ascending: true })

  if (!pipelines || pipelines.length === 0) {
    const auditUserId = await resolveAuditUserId(db, account.id)
    const seeded = await createPipelineWithStages(db, account.id, auditUserId, 'Sales Pipeline')
    pipelines = [seeded.pipeline]
  }

  const url = new URL(request.url)
  const requestedId = url.searchParams.get('pipeline_id')?.trim() ?? ''
  const selected =
    pipelines.find((p) => p.id === requestedId) ?? pipelines[0]

  const [stagesRes, dealsRes, membersRes] = await Promise.all([
    db
      .from('pipeline_stages')
      .select('id, pipeline_id, name, color, position, created_at')
      .eq('pipeline_id', selected.id)
      .order('position', { ascending: true }),
    db
      .from('deals')
      .select(
        'id, pipeline_id, stage_id, contact_id, assigned_to, title, value, currency, expected_close_date, notes, status, created_at, updated_at, contact:contacts(id, name, phone, email), assignee:profiles!deals_assigned_to_fkey(user_id, full_name)',
      )
      .eq('account_id', account.id)
      .eq('pipeline_id', selected.id)
      .order('created_at', { ascending: false }),
    db
      .from('profiles')
      .select('user_id, full_name, avatar_url, account_role')
      .eq('account_id', account.id)
      .order('full_name', { ascending: true }),
  ])

  const stages = (stagesRes.data ?? []) as Array<{
    id: string
    name: string
    position: number
    color: string
  }>
  const deals = (dealsRes.data ?? []) as Array<{
    value: number
    status: string | null
    stage_id: string
    updated_at: string | null
    created_at: string
  }>

  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const monthIso = monthStart.toISOString()

  const stagePosMap = new Map(stages.map((s, idx) => [s.id, idx]))
  const totalStages = Math.max(1, stages.length)

  const openDeals = deals.filter((d) => !d.status || d.status === 'open')
  const totalDeals = deals.length
  const pipelineValue = openDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0)
  const avgDealSize = openDeals.length > 0 ? Math.round(pipelineValue / openDeals.length) : 0
  const weightedValue = Math.round(
    openDeals.reduce((sum, d) => {
      const idx = stagePosMap.get(d.stage_id) ?? 0
      const weight = (idx + 1) / totalStages
      return sum + (Number(d.value) || 0) * weight
    }, 0),
  )
  const wonThisMonth = deals.filter(
    (d) => d.status === 'won' && (d.updated_at ?? d.created_at) >= monthIso,
  ).length
  const lostThisMonth = deals.filter(
    (d) => d.status === 'lost' && (d.updated_at ?? d.created_at) >= monthIso,
  ).length

  return NextResponse.json({
    pipelines,
    selected_pipeline_id: selected.id,
    stages,
    deals,
    team_members: membersRes.data ?? [],
    analytics: {
      total_deals: totalDeals,
      pipeline_value: pipelineValue,
      avg_deal_size: avgDealSize,
      weighted_value: weightedValue,
      won_this_month: wonThisMonth,
      lost_this_month: lostThisMonth,
    },
  })
}

/**
 * POST /api/partner/v1/merchants/[id]/pipelines
 * Creates a new pipeline with WatBot's 5 default stages.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name) {
    return NextResponse.json({ error: 'name is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.pipeline.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed CRM pipeline (POST)',
  })

  try {
    const auditUserId = await resolveAuditUserId(db, account.id)
    const created = await createPipelineWithStages(db, account.id, auditUserId, name)
    return NextResponse.json(created, { status: 201 })
  } catch (err) {
    console.error('[partner/pipelines POST] error:', err)
    return NextResponse.json({ error: 'Failed to create pipeline.' }, { status: 500 })
  }
}

/**
 * PATCH /api/partner/v1/merchants/[id]/pipelines
 * Rename a pipeline or manage stages (`action`: rename_pipeline | add_stage | rename_stage | delete_stage).
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    pipeline_id?: unknown
    name?: unknown
    stage_id?: unknown
    color?: unknown
    action?: unknown
  } | null

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.pipeline.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed CRM pipeline (PATCH)',
  })

  const pipelineId = typeof body?.pipeline_id === 'string' ? body.pipeline_id.trim() : ''
  const action = typeof body?.action === 'string' ? body.action.trim() : 'rename_pipeline'

  if (action === 'rename_pipeline') {
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    if (!pipelineId || !name) {
      return NextResponse.json({ error: 'pipeline_id and name are required.' }, { status: 400 })
    }
    const { data, error } = await db
      .from('pipelines')
      .update({ name: name.slice(0, 100) })
      .eq('id', pipelineId)
      .eq('account_id', account.id)
      .select('id, name')
      .single()
    if (error || !data) {
      return NextResponse.json({ error: 'Pipeline not found or update failed.' }, { status: 404 })
    }
    return NextResponse.json({ pipeline: data })
  }

  if (action === 'add_stage') {
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    const color =
      typeof body?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
        ? body.color.trim()
        : '#3b82f6'
    if (!pipelineId || !name) {
      return NextResponse.json({ error: 'pipeline_id and name are required.' }, { status: 400 })
    }
    const { data: pipe } = await db
      .from('pipelines')
      .select('id')
      .eq('id', pipelineId)
      .eq('account_id', account.id)
      .maybeSingle()
    if (!pipe) {
      return NextResponse.json({ error: 'Pipeline not found.' }, { status: 404 })
    }
    const { data: maxStage } = await db
      .from('pipeline_stages')
      .select('position')
      .eq('pipeline_id', pipelineId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle()
    const nextPos = (maxStage?.position ?? -1) + 1
    const { data: stage, error } = await db
      .from('pipeline_stages')
      .insert({
        account_id: account.id,
        pipeline_id: pipelineId,
        name: name.slice(0, 60),
        color,
        position: nextPos,
      })
      .select('id, pipeline_id, name, color, position')
      .single()
    if (error || !stage) {
      return NextResponse.json({ error: 'Failed to add stage.' }, { status: 500 })
    }
    return NextResponse.json({ stage }, { status: 201 })
  }

  if (action === 'rename_stage') {
    const stageId = typeof body?.stage_id === 'string' ? body.stage_id.trim() : ''
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    if (!stageId || !name) {
      return NextResponse.json({ error: 'stage_id and name are required.' }, { status: 400 })
    }
    const { data: stage } = await db
      .from('pipeline_stages')
      .select('id, pipeline_id')
      .eq('id', stageId)
      .eq('account_id', account.id)
      .maybeSingle()
    if (!stage) {
      return NextResponse.json({ error: 'Stage not found.' }, { status: 404 })
    }
    const patch: Record<string, unknown> = { name: name.slice(0, 60) }
    if (typeof body?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())) {
      patch.color = body.color.trim()
    }
    const { data: updated, error } = await db
      .from('pipeline_stages')
      .update(patch)
      .eq('id', stageId)
      .eq('account_id', account.id)
      .select('id, pipeline_id, name, color, position')
      .single()
    if (error || !updated) {
      return NextResponse.json({ error: 'Failed to update stage.' }, { status: 500 })
    }
    return NextResponse.json({ stage: updated })
  }

  if (action === 'delete_stage') {
    const stageId = typeof body?.stage_id === 'string' ? body.stage_id.trim() : ''
    if (!stageId) {
      return NextResponse.json({ error: 'stage_id is required.' }, { status: 400 })
    }
    const { error } = await db
      .from('pipeline_stages')
      .delete()
      .eq('id', stageId)
      .eq('account_id', account.id)
    if (error) {
      return NextResponse.json({ error: 'Failed to delete stage.' }, { status: 500 })
    }
    return NextResponse.json({ deleted: true, stage_id: stageId })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}

/**
 * DELETE /api/partner/v1/merchants/[id]/pipelines?pipeline_id=...
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let pipelineId = url.searchParams.get('pipeline_id')?.trim() ?? ''
  if (!pipelineId) {
    const body = (await request.json().catch(() => null)) as { pipeline_id?: unknown } | null
    pipelineId = typeof body?.pipeline_id === 'string' ? body.pipeline_id.trim() : ''
  }
  if (!pipelineId) {
    return NextResponse.json({ error: 'pipeline_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.pipeline.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed CRM pipeline (DELETE)',
  })

  const { count } = await db
    .from('pipelines')
    .select('id', { count: 'exact', head: true })
    .eq('account_id', account.id)

  if ((count ?? 0) <= 1) {
    return NextResponse.json(
      { error: 'Cannot delete the last remaining pipeline.' },
      { status: 400 },
    )
  }

  const { error } = await db
    .from('pipelines')
    .delete()
    .eq('id', pipelineId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete pipeline.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, pipeline_id: pipelineId })
}
