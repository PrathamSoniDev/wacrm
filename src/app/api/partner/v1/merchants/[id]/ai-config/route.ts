import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/ai-config
 *
 * Returns safe AI assistant settings for inside-BALLX UI.
 * Never returns any API key.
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

  const { data: cfg } = await db
    .from('ai_configs')
    .select(
      'provider, model, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, updated_at',
    )
    .eq('account_id', account.id)
    .maybeSingle()

  return NextResponse.json({
    configured: Boolean(cfg),
    provider: cfg?.provider ?? 'gemini',
    model: cfg?.model ?? 'gemini-2.5-flash-lite',
    system_prompt: cfg?.system_prompt ?? '',
    is_active: cfg?.is_active ?? true,
    auto_reply_enabled: cfg?.auto_reply_enabled ?? true,
    auto_reply_max_per_conversation: cfg?.auto_reply_max_per_conversation ?? 10,
    updated_at: cfg?.updated_at ?? null,
  })
}

/**
 * PATCH /api/partner/v1/merchants/[id]/ai-config
 *
 * Updates system prompt and auto-reply toggles from inside BALLX.
 * Platform-managed Gemini credentials are preserved and never exposed.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    system_prompt?: unknown
    is_active?: unknown
    auto_reply_enabled?: unknown
    auto_reply_max_per_conversation?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (typeof body.system_prompt === 'string') {
    patch.system_prompt = body.system_prompt.trim().slice(0, 8000)
  }
  if (typeof body.is_active === 'boolean') {
    patch.is_active = body.is_active
  }
  if (typeof body.auto_reply_enabled === 'boolean') {
    patch.auto_reply_enabled = body.auto_reply_enabled
  }
  if (
    typeof body.auto_reply_max_per_conversation === 'number' &&
    Number.isFinite(body.auto_reply_max_per_conversation)
  ) {
    patch.auto_reply_max_per_conversation = Math.max(
      1,
      Math.min(100, Math.floor(body.auto_reply_max_per_conversation)),
    )
  }

  const { data: existing } = await db
    .from('ai_configs')
    .select('id')
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json(
      { error: 'AI config not initialized for this workspace yet.' },
      { status: 404 },
    )
  }

  const { data: updated, error } = await db
    .from('ai_configs')
    .update(patch)
    .eq('account_id', account.id)
    .select(
      'provider, model, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, updated_at',
    )
    .single()

  if (error || !updated) {
    return NextResponse.json(
      { error: 'Failed to update AI settings.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ ok: true, ...updated })
}
