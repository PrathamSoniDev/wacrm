import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { emitPartnerWebhook } from '@/lib/partner/webhooks'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { seedBallxBillingTemplates } from '@/lib/partner/ballx-billing-templates'
import { encrypt } from '@/lib/whatsapp/encryption'
import {
  listWabaPhoneNumbers,
  subscribeWabaToApp,
  verifyPhoneNumber,
} from '@/lib/whatsapp/meta-api'
import { resolveVerifyTokenForSave } from '@/lib/whatsapp/verify-token'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/whatsapp
 *
 * Returns safe WhatsApp connection metadata for inside-BALLX UI.
 * Never returns access_token or verify_token.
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
    .from('whatsapp_config')
    .select(
      'status, display_phone_number, verified_name, phone_number_id, waba_id, connection_method, coexistence_enabled, connected_at, updated_at',
    )
    .eq('account_id', account.id)
    .maybeSingle()

  if (!cfg) {
    return NextResponse.json({
      connected: false,
      status: 'disconnected',
      display_phone_number: null,
      verified_name: null,
      phone_number_id: null,
      waba_id: null,
      connection_method: null,
      coexistence_enabled: false,
      connected_at: null,
    })
  }

  return NextResponse.json({
    connected: cfg.status === 'connected',
    status: cfg.status,
    display_phone_number: cfg.display_phone_number ?? null,
    verified_name: cfg.verified_name ?? null,
    phone_number_id: cfg.phone_number_id ?? null,
    waba_id: cfg.waba_id ?? null,
    connection_method: cfg.connection_method ?? null,
    coexistence_enabled: Boolean(cfg.coexistence_enabled),
    connected_at: cfg.connected_at ?? null,
    updated_at: cfg.updated_at ?? null,
  })
}

/**
 * POST /api/partner/v1/merchants/[id]/whatsapp
 *
 * Direct WhatsApp Cloud API registration — ZERO Facebook popup and ZERO
 * shared dropdown of other users' phone numbers! Verifies the supplied
 * credentials directly with Meta Graph API, enforces cross-account
 * phone_number_id uniqueness (409 Conflict), subscribes WABA webhooks,
 * encrypts access_token with AES-256-GCM, and emits merchant.whatsapp_connected.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    phone_number_id?: unknown
    waba_id?: unknown
    access_token?: unknown
  } | null

  const phoneNumberId =
    typeof body?.phone_number_id === 'string' ? body.phone_number_id.trim() : ''
  const wabaId = typeof body?.waba_id === 'string' ? body.waba_id.trim() : ''
  const accessToken =
    typeof body?.access_token === 'string' ? body.access_token.trim() : ''

  if (!phoneNumberId || !wabaId || !accessToken) {
    return NextResponse.json(
      { error: 'phone_number_id, waba_id, and access_token are required.' },
      { status: 400 },
    )
  }

  if (!/^\d{5,30}$/.test(phoneNumberId) || !/^\d{5,30}$/.test(wabaId)) {
    return NextResponse.json(
      { error: 'phone_number_id and waba_id must be numeric Meta identifiers.' },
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
      { error: 'Active subscription is required to connect WhatsApp.' },
      { status: 403 },
    )
  }

  // Enforce strict cross-account ownership lock on active phone_number_id
  const { data: claimed, error: claimErr } = await db
    .from('whatsapp_config')
    .select('account_id')
    .eq('phone_number_id', phoneNumberId)
    .neq('account_id', account.id)
    .eq('status', 'connected')
    .maybeSingle()

  if (claimErr) {
    return NextResponse.json(
      { error: 'Failed to validate WhatsApp number ownership.' },
      { status: 500 },
    )
  }
  if (claimed) {
    return NextResponse.json(
      {
        error:
          'This WhatsApp Business number is already connected to another WatBot workspace. Disconnect it from the existing workspace first.',
        code: 'phone_number_already_claimed',
      },
      { status: 409 },
    )
  }

  // Verify credentials directly with Meta Graph API
  let phoneInfo: { display_phone_number?: string; verified_name?: string }
  try {
    phoneInfo = await verifyPhoneNumber({ phoneNumberId, accessToken })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Meta rejected the Phone Number ID or Access Token.'
    return NextResponse.json(
      { error: `Meta verification failed: ${message}` },
      { status: 400 },
    )
  }

  // Confirm the phone number belongs to the supplied WABA ID
  try {
    const wabaNumbers = await listWabaPhoneNumbers({ wabaId, accessToken })
    const owns = wabaNumbers.some((n) => String(n.id) === phoneNumberId)
    if (!owns) {
      return NextResponse.json(
        { error: 'This Phone Number ID does not belong to the provided WABA ID.' },
        { status: 400 },
      )
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to verify WABA ownership with Meta.'
    return NextResponse.json(
      { error: `WABA verification failed: ${message}` },
      { status: 400 },
    )
  }

  // Subscribe WABA to WatBot webhook app (non-fatal if already subscribed)
  try {
    await subscribeWabaToApp({ wabaId, accessToken })
  } catch (err) {
    console.warn('[partner/whatsapp POST] subscribeWabaToApp warning:', err)
  }

  const { data: existing } = await db
    .from('whatsapp_config')
    .select('id, verify_token')
    .eq('account_id', account.id)
    .maybeSingle()

  const nowIso = new Date().toISOString()
  const encryptedAccessToken = encrypt(accessToken)
  const fallbackVerify = existing?.verify_token
    ? undefined
    : randomBytes(24).toString('hex')
  const encryptedVerifyToken = resolveVerifyTokenForSave(
    fallbackVerify,
    existing?.verify_token ?? null,
  )

  const row = {
    phone_number_id: phoneNumberId,
    waba_id: wabaId,
    access_token: encryptedAccessToken,
    verify_token: encryptedVerifyToken,
    status: 'connected' as const,
    connected_at: nowIso,
    registered_at: nowIso,
    subscribed_apps_at: nowIso,
    last_registration_error: null,
    connection_method: 'manual' as const,
    coexistence_enabled: false,
    display_phone_number: phoneInfo.display_phone_number ?? null,
    verified_name: phoneInfo.verified_name ?? null,
    updated_at: nowIso,
  }

  const writeRes = existing
    ? await db.from('whatsapp_config').update(row).eq('account_id', account.id)
    : await db.from('whatsapp_config').insert({
        account_id: account.id,
        user_id: account.owner_user_id,
        ...row,
      })

  if (writeRes.error) {
    return NextResponse.json(
      { error: 'Failed to persist WhatsApp configuration.' },
      { status: 500 },
    )
  }

  await emitPartnerWebhook(db, {
    partnerSource: auth.partnerSource,
    accountId: account.id,
    eventType: 'merchant.whatsapp_connected',
    data: {
      external_merchant_id: account.external_merchant_id,
      display_phone_number: phoneInfo.display_phone_number ?? null,
      verified_name: phoneInfo.verified_name ?? null,
      connection_method: 'manual',
    },
  })

  if (auth.partnerSource === 'ballx') {
    void seedBallxBillingTemplates(db, account.id).catch((err) => {
      console.warn('[ballx-billing-templates] auto-seed warning:', err)
    })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.whatsapp.connected',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: `/api/partner/v1/merchants/${id}/whatsapp`,
    statusCode: 200,
    summary: `Connected WhatsApp ${phoneInfo.display_phone_number ?? phoneNumberId}`,
    metadata: {
      display_phone_number: phoneInfo.display_phone_number ?? null,
      verified_name: phoneInfo.verified_name ?? null,
      connection_method: 'manual',
    },
  })

  return NextResponse.json({
    connected: true,
    status: 'connected',
    display_phone_number: phoneInfo.display_phone_number ?? null,
    verified_name: phoneInfo.verified_name ?? null,
    connection_method: 'manual',
  })
}

/**
 * DELETE /api/partner/v1/merchants/[id]/whatsapp
 *
 * Cleanly disconnects the workspace's WhatsApp number so it can be re-linked.
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { error } = await db
    .from('whatsapp_config')
    .update({
      status: 'disconnected',
      updated_at: new Date().toISOString(),
    })
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json(
      { error: 'Failed to disconnect WhatsApp number.' },
      { status: 500 },
    )
  }

  await emitPartnerWebhook(db, {
    partnerSource: auth.partnerSource,
    accountId: account.id,
    eventType: 'merchant.whatsapp_disconnected',
    data: { external_merchant_id: account.external_merchant_id },
  })

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.whatsapp.disconnected',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: `/api/partner/v1/merchants/${id}/whatsapp`,
    statusCode: 200,
    summary: 'Disconnected WhatsApp number',
  })

  return NextResponse.json({ connected: false, status: 'disconnected' })
}
