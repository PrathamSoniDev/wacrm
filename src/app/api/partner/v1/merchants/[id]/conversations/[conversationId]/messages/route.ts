import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import { sendMessageToConversation, SendMessageError } from '@/lib/whatsapp/send-message'

const WINDOW_24H_MS = 24 * 60 * 60 * 1000

/**
 * POST /api/partner/v1/merchants/[id]/conversations/[conversationId]/messages
 *
 * Send an outbound WhatsApp message from Dokan Stage 2 embedded chat while
 * enforcing workspace active status and Meta's 24-hour customer service window.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; conversationId: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, conversationId } = await params
  let body: { text?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const text = typeof body.text === 'string' ? body.text.trim() : ''
  if (!text) {
    return NextResponse.json({ error: 'text is required.' }, { status: 400 })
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

  try {
    const auditUserId = await resolveAuditUserId(db, account.id)
    const result = await sendMessageToConversation(db, account.id, {
      conversationId,
      messageType: 'text',
      contentText: text,
      senderId: auditUserId,
    })

    return NextResponse.json(
      {
        sent: true,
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
