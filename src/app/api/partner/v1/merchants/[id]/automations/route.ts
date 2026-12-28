import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { insertSteps, type BuilderStepInput } from '@/lib/automations/steps-tree'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/automations
 * Lists automations along with their primary reply message (`reply_text`).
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
    .from('automations')
    .select('id, name, description, trigger_type, trigger_config, is_active, created_at, updated_at')
    .eq('account_id', account.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    return NextResponse.json({ error: 'Failed to list automations.' }, { status: 500 })
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>
  const ids = rows.map((r) => String(r.id))
  const replyMap = new Map<string, string>()

  if (ids.length > 0) {
    const { data: steps } = await db
      .from('automation_steps')
      .select('automation_id, step_type, step_config')
      .in('automation_id', ids)
      .order('step_order', { ascending: true })

    for (const s of (steps ?? []) as Array<{
      automation_id: string
      step_type: string
      step_config: { message?: string } | null
    }>) {
      if (!replyMap.has(s.automation_id) && s.step_type === 'send_message' && s.step_config?.message) {
        replyMap.set(s.automation_id, String(s.step_config.message))
      }
    }
  }

  const automations = rows.map((r) => ({
    ...r,
    reply_text: replyMap.get(String(r.id)) ?? '',
  }))

  return NextResponse.json({ automations })
}

/**
 * POST /api/partner/v1/merchants/[id]/automations
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    name?: unknown
    trigger_type?: unknown
    keyword?: unknown
    reply_text?: unknown
    is_active?: unknown
  } | null

  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const triggerType =
    body?.trigger_type === 'first_message' ||
    body?.trigger_type === 'keyword' ||
    body?.trigger_type === 'any_message'
      ? body.trigger_type
      : 'keyword'
  const keyword = typeof body?.keyword === 'string' ? body.keyword.trim() : ''
  const replyText = typeof body?.reply_text === 'string' ? body.reply_text.trim() : ''
  const isActive = body?.is_active !== false

  if (!name || !replyText) {
    return NextResponse.json({ error: 'name and reply_text are required.' }, { status: 400 })
  }
  if (triggerType === 'keyword' && !keyword) {
    return NextResponse.json(
      { error: 'keyword is required when trigger_type is keyword.' },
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
    action: 'partner.automation.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed automation rule (POST)',
  })
  if (account.partner_status !== 'active') {
    return NextResponse.json({ error: 'Active subscription required.' }, { status: 403 })
  }

  const triggerConfig =
    triggerType === 'keyword'
      ? {
          keywords: keyword
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          match: 'contains',
        }
      : {}

  const { data: created, error } = await db
    .from('automations')
    .insert({
      account_id: account.id,
      user_id: account.owner_user_id,
      name: name.slice(0, 120),
      description: 'Created from BALLX WhatsApp Pro dashboard',
      trigger_type: triggerType,
      trigger_config: triggerConfig,
      is_active: isActive,
    })
    .select('id, name, trigger_type, trigger_config, is_active, created_at')
    .single()

  if (error || !created) {
    return NextResponse.json({ error: 'Failed to create automation.' }, { status: 500 })
  }

  const steps: BuilderStepInput[] = [
    {
      step_type: 'send_message',
      step_config: { message: replyText },
    },
  ]

  try {
    await insertSteps(created.id as string, steps)
  } catch (err) {
    console.warn('[partner/automations POST] insertSteps warning:', err)
  }

  return NextResponse.json({ automation: { ...created, reply_text: replyText } }, { status: 201 })
}

/**
 * PATCH /api/partner/v1/merchants/[id]/automations
 * Full edit + active/pause toggle for an automation.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    automation_id?: unknown
    name?: unknown
    trigger_type?: unknown
    keyword?: unknown
    reply_text?: unknown
    is_active?: unknown
  } | null

  const automationId =
    typeof body?.automation_id === 'string' ? body.automation_id.trim() : ''
  if (!automationId) {
    return NextResponse.json({ error: 'automation_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.automation.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed automation rule (PATCH)',
  })

  const { data: existing } = await db
    .from('automations')
    .select('id, trigger_type')
    .eq('id', automationId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Automation not found.' }, { status: 404 })
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (typeof body?.name === 'string' && body.name.trim()) {
    patch.name = body.name.trim().slice(0, 120)
  }
  if (typeof body?.is_active === 'boolean') {
    patch.is_active = body.is_active
  }
  const effectiveTrigger =
    body?.trigger_type === 'first_message' ||
    body?.trigger_type === 'keyword' ||
    body?.trigger_type === 'any_message'
      ? body.trigger_type
      : null
  if (effectiveTrigger) {
    patch.trigger_type = effectiveTrigger
  }
  if (typeof body?.keyword === 'string') {
    const kws = body.keyword
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
    patch.trigger_config =
      (effectiveTrigger ?? existing.trigger_type) === 'keyword'
        ? { keywords: kws, match: 'contains' }
        : {}
  }

  const { data: updated, error } = await db
    .from('automations')
    .update(patch)
    .eq('id', automationId)
    .eq('account_id', account.id)
    .select('id, name, trigger_type, trigger_config, is_active, updated_at')
    .single()

  if (error || !updated) {
    return NextResponse.json({ error: 'Failed to update automation.' }, { status: 500 })
  }

  let updatedReply: string | undefined
  if (typeof body?.reply_text === 'string' && body.reply_text.trim()) {
    updatedReply = body.reply_text.trim()
    await db.from('automation_steps').delete().eq('automation_id', automationId)
    await insertSteps(automationId, [
      {
        step_type: 'send_message',
        step_config: { message: updatedReply },
      },
    ])
  }

  return NextResponse.json({
    automation: {
      ...updated,
      ...(updatedReply !== undefined ? { reply_text: updatedReply } : {}),
    },
  })
}

/**
 * DELETE /api/partner/v1/merchants/[id]/automations?automation_id=...
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let automationId = url.searchParams.get('automation_id')?.trim() ?? ''
  if (!automationId) {
    const body = (await request.json().catch(() => null)) as { automation_id?: unknown } | null
    automationId = typeof body?.automation_id === 'string' ? body.automation_id.trim() : ''
  }
  if (!automationId) {
    return NextResponse.json({ error: 'automation_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.automation.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed automation rule (DELETE)',
  })

  await db.from('automation_steps').delete().eq('automation_id', automationId)
  const { error } = await db
    .from('automations')
    .delete()
    .eq('id', automationId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete automation.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, automation_id: automationId })
}
