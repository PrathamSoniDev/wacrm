import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import { sendMessageToConversation, SendMessageError } from '@/lib/whatsapp/send-message'

const WINDOW_24H_MS = 24 * 60 * 60 * 1000

/**
 * POST /api/partner/v1/merchants/[id]/conversations/[conversationId]/messages
 *
 * Sends an outbound WhatsApp text or approved template message from inside BALLX.
 * - Free-form `text` enforces Meta's 24-hour customer service window (`422 window_24h_closed`).
 * - Approved `template` messages bypass the 24-hour window so agents can re-engage expired threads!
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; conversationId: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, conversationId } = await params
  let body: {
    message_type?: string
    text?: string
    template_name?: string
    template_language?: string
    template_params?: string[]
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const messageType = body.message_type === 'template' ? 'template' : 'text'
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const templateName =
    typeof body.template_name === 'string' ? body.template_name.trim() : ''
  const templateLanguage =
    typeof body.template_language === 'string' && body.template_language.trim()
      ? body.template_language.trim()
      : 'pt_BR'
  const templateParams = Array.isArray(body.template_params)
    ? body.template_params.map((v) => String(v))
    : undefined

  if (messageType === 'text' && !text) {
    return NextResponse.json({ error: 'text is required.' }, { status: 400 })
  }
  if (messageType === 'template' && !templateName) {
    return NextResponse.json(
      { error: 'template_name is required for template messages.' },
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
      { error: 'Workspace is suspended or canceled.', code: 'workspace_inactive' },
      { status: 403 },
    )
  }

  const { data: conv } = await db
    .from('conversations')
    .select('id, last_inbound_at')
    .eq('id', conversationId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!conv) {
    return NextResponse.json(
      { error: 'Conversation not found.' },
      { status: 404 },
    )
  }

  // Enforce Meta's 24-hour customer service window ONLY for non-template replies.
  if (messageType === 'text') {
    const lastInboundMs = conv.last_inbound_at
      ? Date.parse(conv.last_inbound_at)
      : 0
    if (!lastInboundMs || Date.now() - lastInboundMs >= WINDOW_24H_MS) {
      return NextResponse.json(
        {
          error:
            'The 24-hour customer service window is closed. A WhatsApp template message is required to re-initiate.',
          code: 'window_24h_closed',
        },
        { status: 422 },
      )
    }
  }

  try {
    const auditUserId = await resolveAuditUserId(db, account.id)
    const result =
      messageType === 'template'
        ? await sendMessageToConversation(db, account.id, {
            conversationId,
            messageType: 'template',
            templateName,
            templateLanguage,
            templateParams,
            senderId: auditUserId,
          })
        : await sendMessageToConversation(db, account.id, {
            conversationId,
            messageType: 'text',
            contentText: text,
            senderId: auditUserId,
          })

    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.message.sent',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'POST',
      path: `/api/partner/v1/merchants/${id}/conversations/${conversationId}/messages`,
      statusCode: 201,
      summary:
        messageType === 'template'
          ? `Sent WhatsApp template "${templateName}"`
          : 'Sent WhatsApp reply message',
      metadata: {
        conversation_id: conversationId,
        message_type: messageType,
        message_id: result.messageId,
      },
    })

    return NextResponse.json(
      {
        sent: true,
        message_type: messageType,
        message_id: result.messageId,
        whatsapp_message_id: result.whatsappMessageId,
      },
      { status: 201 },
    )
  } catch (err) {
    if (err instanceof SendMessageError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status },
      )
    }
    console.error('Error in partner message send:', err)
    return NextResponse.json(
      { error: 'Failed to send WhatsApp message.' },
      { status: 500 },
    )
  }
}
