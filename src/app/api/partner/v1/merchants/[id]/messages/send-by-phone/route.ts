import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { normalizeVerifiedPhone } from '@/lib/partner/ballx-store-tools'
import {
  sendMessageToConversation,
  SendMessageError,
} from '@/lib/whatsapp/send-message'

type Params = { params: Promise<{ id: string }> }

const WINDOW_24H_MS = 24 * 60 * 60 * 1000

/**
 * POST /api/partner/v1/merchants/[id]/messages/send-by-phone
 *
 * Universal WhatsApp delivery hub powering `ballx_whatsapp_enviar` for both
 * WatBot Connect billing reminders and BALLX Sócio 3.8.1 club reminders.
 *
 * Meta 24h rule:
 *   - If the customer's 24h window is OPEN and `message` is provided (and
 *     `force_template` is not true) → sends plain text.
 *   - Otherwise, if `template` is provided → sends the approved Meta template
 *     with `language` (default `pt_BR`) and `params` (`{{1}}..{{4}}`).
 *   - Otherwise → returns HTTP 409 (`window_closed`).
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    phone?: unknown
    message?: unknown
    template?: unknown
    language?: unknown
    params?: unknown
    force_template?: unknown
    contact_name?: unknown
    metadata?: unknown
  } | null

  const cleanPhone = normalizeVerifiedPhone(
    typeof body?.phone === 'string' || typeof body?.phone === 'number'
      ? String(body.phone)
      : '',
  )
  if (cleanPhone.length < 8) {
    return NextResponse.json(
      { error: 'Valid phone number (digits only, >= 8 digits) is required.' },
      { status: 400 },
    )
  }

  const messageText =
    typeof body?.message === 'string' ? body.message.trim() : ''
  const templateName =
    typeof body?.template === 'string' ? body.template.trim() : ''
  const templateLanguage =
    typeof body?.language === 'string' && body.language.trim()
      ? body.language.trim()
      : 'pt_BR'
  const templateParams = Array.isArray(body?.params)
    ? body.params.map((v) => String(v ?? ''))
    : undefined
  const forceTemplate = body?.force_template === true
  const contactName =
    typeof body?.contact_name === 'string' && body.contact_name.trim()
      ? body.contact_name.trim()
      : templateParams?.[0]?.trim() || null

  if (!messageText && !templateName) {
    return NextResponse.json(
      { error: 'Either message or template is required.' },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  if (account.partner_status === 'suspended' || account.partner_status === 'canceled') {
    return NextResponse.json(
      { error: 'Workspace is suspended or canceled.', code: 'workspace_inactive' },
      { status: 403 },
    )
  }

  // 1. Find or create contact scoped strictly to this account
  const { data: existingContact } = await db
    .from('contacts')
    .select('id, phone')
    .eq('account_id', account.id)
    .in('phone', [cleanPhone, `+${cleanPhone}`])
    .limit(1)
    .maybeSingle()

  let contactId = existingContact?.id as string | undefined
  if (!contactId) {
    const { data: createdContact, error: contactErr } = await db
      .from('contacts')
      .insert({
        account_id: account.id,
        phone: cleanPhone,
        name: contactName,
      })
      .select('id')
      .single()

    if (contactErr || !createdContact?.id) {
      return NextResponse.json(
        { error: 'Failed to create contact record.' },
        { status: 500 },
      )
    }
    contactId = createdContact.id as string
  }

  // 2. Find or create conversation scoped strictly to this account & contact
  const { data: existingConv } = await db
    .from('conversations')
    .select('id, last_inbound_at')
    .eq('account_id', account.id)
    .eq('contact_id', contactId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let conversationId = existingConv?.id as string | undefined
  let lastInboundMs = existingConv?.last_inbound_at
    ? Date.parse(existingConv.last_inbound_at as string)
    : 0

  if (!conversationId) {
    const { data: createdConv, error: convErr } = await db
      .from('conversations')
      .insert({
        account_id: account.id,
        contact_id: contactId,
        status: 'open',
      })
      .select('id, last_inbound_at')
      .single()

    if (convErr || !createdConv?.id) {
      return NextResponse.json(
        { error: 'Failed to create conversation record.' },
        { status: 500 },
      )
    }
    conversationId = createdConv.id as string
    lastInboundMs = 0
  }

  const windowOpen =
    lastInboundMs > 0 && Date.now() - lastInboundMs < WINDOW_24H_MS

  const sendVia: 'text' | 'template' | null =
    windowOpen && messageText && !forceTemplate
      ? 'text'
      : templateName
        ? 'template'
        : null

  if (!sendVia) {
    return NextResponse.json(
      {
        error:
          'The 24-hour customer service window is closed and no template was specified.',
        code: 'window_closed',
      },
      { status: 409 },
    )
  }

  try {
    const auditUserId = await resolveAuditUserId(db, account.id)
    const result =
      sendVia === 'template'
        ? await sendMessageToConversation(db, account.id, {
            conversationId,
            messageType: 'template',
            templateName,
            templateLanguage,
            templateParams,
            contentText: messageText || null,
            senderId: auditUserId,
          })
        : await sendMessageToConversation(db, account.id, {
            conversationId,
            messageType: 'text',
            contentText: messageText,
            senderId: auditUserId,
          })

    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.message.sent_by_phone',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'POST',
      path: `/api/partner/v1/merchants/${id}/messages/send-by-phone`,
      statusCode: 201,
      summary:
        sendVia === 'template'
          ? `Sent template "${templateName}" to ${cleanPhone}`
          : `Sent message to ${cleanPhone}`,
      metadata: {
        sent_via: sendVia,
        conversation_id: conversationId,
        contact_id: contactId,
        message_id: result.messageId,
      },
    })

    return NextResponse.json(
      {
        ok: true,
        sent_via: sendVia,
        whatsapp_message_id: result.whatsappMessageId,
        message_id: result.messageId,
        conversation_id: conversationId,
        contact_id: contactId,
      },
      { status: 201 },
    )
  } catch (err) {
    if (err instanceof SendMessageError) {
      return NextResponse.json(
        { ok: false, error: err.message, code: err.code },
        { status: err.status },
      )
    }
    console.error('[partner send-by-phone] failed:', err)
    return NextResponse.json(
      { ok: false, error: 'Failed to send WhatsApp message.' },
      { status: 500 },
    )
  }
}
