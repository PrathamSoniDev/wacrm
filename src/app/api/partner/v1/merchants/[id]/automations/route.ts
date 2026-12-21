import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { insertSteps, type BuilderStepInput } from '@/lib/automations/steps-tree'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/automations
 * Lists automations for inside-BALLX Automations tab.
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
    return NextResponse.json(
      { error: 'Failed to list automations.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ automations: data ?? [] })
}

/**
 * POST /api/partner/v1/merchants/[id]/automations
 * Creates a simple reply automation (welcome / keyword) directly from BALLX.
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
  const replyText =
    typeof body?.reply_text === 'string' ? body.reply_text.trim() : ''
  const isActive = body?.is_active !== false

  if (!name || !replyText) {
    return NextResponse.json(
      { error: 'name and reply_text are required.' },
      { status: 400 },
    )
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
  if (account.partner_status !== 'active') {
    return NextResponse.json(
      { error: 'Active subscription required.' },
      { status: 403 },
    )
  }

  const triggerConfig =
    triggerType === 'keyword' ? { keywords: [keyword], match: 'contains' } : {}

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
    return NextResponse.json(
      { error: 'Failed to create automation.' },
      { status: 500 },
    )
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

  return NextResponse.json({ automation: created }, { status: 201 })
}

/**
 * PATCH /api/partner/v1/merchants/[id]/automations
 * Toggles `is_active` for an automation belonging to the merchant workspace.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    automation_id?: unknown
    is_active?: unknown
  } | null

  const automationId =
    typeof body?.automation_id === 'string' ? body.automation_id.trim() : ''
  if (!automationId || typeof body?.is_active !== 'boolean') {
    return NextResponse.json(
      { error: 'automation_id and boolean is_active are required.' },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data: updated, error } = await db
    .from('automations')
    .update({
      is_active: body.is_active,
      updated_at: new Date().toISOString(),
    })
    .eq('id', automationId)
    .eq('account_id', account.id)
    .select('id, name, is_active')
    .maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to update automation.' },
      { status: 500 },
    )
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'Automation not found.' },
      { status: 404 },
    )
  }

  return NextResponse.json({ automation: updated })
}
