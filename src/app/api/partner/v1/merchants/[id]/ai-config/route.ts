import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  PLATFORM_MANAGED_KEY_MARKER,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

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
    model: cfg?.model ?? 'gemini-3.5-flash-lite',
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
      Math.min(20, Math.floor(body.auto_reply_max_per_conversation)),
    )
  }

  const { data: existing } = await db
    .from('ai_configs')
    .select('id')
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    const { data: created, error: createErr } = await db
      .from('ai_configs')
      .upsert(
        {
          account_id: account.id,
          created_by: account.owner_user_id,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          base_url: null,
          api_key: PLATFORM_MANAGED_KEY_MARKER,
          system_prompt:
            typeof patch.system_prompt === 'string' ? patch.system_prompt : '',
          is_active:
            typeof patch.is_active === 'boolean' ? patch.is_active : true,
          auto_reply_enabled:
            typeof patch.auto_reply_enabled === 'boolean'
              ? patch.auto_reply_enabled
              : true,
          auto_reply_max_per_conversation:
            typeof patch.auto_reply_max_per_conversation === 'number'
              ? patch.auto_reply_max_per_conversation
              : 10,
        },
        { onConflict: 'account_id' },
      )
      .select(
        'provider, model, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, updated_at',
      )
      .single()

    if (createErr || !created) {
      console.error('[partner ai-config PATCH] upsert failed:', createErr)
      return NextResponse.json(
        { error: 'Failed to initialize AI settings.' },
        { status: 500 },
      )
    }

    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.ai_config.updated',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'PATCH',
      path: `/api/partner/v1/merchants/${id}/ai-config`,
      statusCode: 200,
      summary: 'Initialized AI assistant configuration',
      metadata: {
        is_active: created.is_active,
        auto_reply_enabled: created.auto_reply_enabled,
        auto_reply_max_per_conversation: created.auto_reply_max_per_conversation,
      },
    })

    return NextResponse.json({ ok: true, ...created })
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
    console.error('[partner ai-config PATCH] update failed:', error)
    return NextResponse.json(
      { error: 'Failed to update AI settings.' },
      { status: 500 },
    )
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.ai_config.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: `/api/partner/v1/merchants/${id}/ai-config`,
    statusCode: 200,
    summary: 'Updated AI assistant configuration',
    metadata: {
      is_active: updated.is_active,
      auto_reply_enabled: updated.auto_reply_enabled,
      auto_reply_max_per_conversation: updated.auto_reply_max_per_conversation,
    },
  })

  return NextResponse.json({ ok: true, ...updated })
}
