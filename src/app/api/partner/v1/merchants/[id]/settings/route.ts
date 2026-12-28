import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

const ALLOWED_LOCALES = new Set(['pt', 'en', 'es'])

/**
 * GET /api/partner/v1/merchants/[id]/settings
 * Returns safe workspace settings, WhatsApp metadata (no secrets), and team members.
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

  const [acctRowRes, waRes, membersRes] = await Promise.all([
    db
      .from('accounts')
      .select(
        'id, name, locale, partner_plan, partner_status, ai_monthly_reply_limit, ai_monthly_replies_used, ai_extra_credits, created_at',
      )
      .eq('id', account.id)
      .single(),
    db
      .from('whatsapp_config')
      .select(
        'status, display_phone_number, verified_name, phone_number_id, waba_id, connection_method, coexistence_enabled, mirror_inbound_media, connected_at',
      )
      .eq('account_id', account.id)
      .maybeSingle(),
    db
      .from('profiles')
      .select('user_id, full_name, email, account_role, avatar_url')
      .eq('account_id', account.id)
      .order('full_name', { ascending: true }),
  ])

  return NextResponse.json({
    account: acctRowRes.data ?? {
      id: account.id,
      name: '',
      locale: 'pt',
      partner_plan: account.partner_plan,
      partner_status: account.partner_status,
      ai_monthly_reply_limit: account.ai_monthly_reply_limit,
      ai_monthly_replies_used: account.ai_monthly_replies_used,
      ai_extra_credits: account.ai_extra_credits,
    },
    whatsapp: waRes.data
      ? {
          connected: waRes.data.status === 'connected',
          status: waRes.data.status,
          display_phone_number: waRes.data.display_phone_number ?? null,
          verified_name: waRes.data.verified_name ?? null,
          phone_number_id: waRes.data.phone_number_id ?? null,
          waba_id: waRes.data.waba_id ?? null,
          connection_method: waRes.data.connection_method ?? null,
          coexistence_enabled: Boolean(waRes.data.coexistence_enabled),
          connected_at: waRes.data.connected_at ?? null,
        }
      : { connected: false, status: 'disconnected' },
    mirror_inbound_media: waRes.data?.mirror_inbound_media ?? true,
    members: membersRes.data ?? [],
  })
}

/**
 * PATCH /api/partner/v1/merchants/[id]/settings
 * Updates workspace name, locale, and WhatsApp media mirroring toggle.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    name?: unknown
    locale?: unknown
    mirror_inbound_media?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const accountPatch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (typeof body.name === 'string' && body.name.trim()) {
    accountPatch.name = body.name.trim().slice(0, 120)
  }
  if (typeof body.locale === 'string' && ALLOWED_LOCALES.has(body.locale.trim().toLowerCase())) {
    accountPatch.locale = body.locale.trim().toLowerCase()
  }

  if (Object.keys(accountPatch).length > 1) {
    const { error } = await db
      .from('accounts')
      .update(accountPatch)
      .eq('id', account.id)
    if (error) {
      return NextResponse.json({ error: 'Failed to update workspace settings.' }, { status: 500 })
    }
  }

  if (typeof body.mirror_inbound_media === 'boolean') {
    await db
      .from('whatsapp_config')
      .update({ mirror_inbound_media: body.mirror_inbound_media })
      .eq('account_id', account.id)
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.settings.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: `/api/partner/v1/merchants/${id}/settings`,
    statusCode: 200,
    summary: 'Updated workspace settings',
    metadata: {
      updated_fields: Object.keys(body),
    },
  })

  return NextResponse.json({ ok: true })
}
