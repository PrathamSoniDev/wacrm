import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

const WINDOW_24H_MS = 24 * 60 * 60 * 1000

/**
 * GET /api/partner/v1/merchants/[id]/conversations
 *
 * Lists conversations with `window_24h_open` status for Dokan Stage 2 embedded
 * chat. Optionally pass `?conversation_id=<uuid>` to include recent messages.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const url = new URL(request.url)
  const conversationId = url.searchParams.get('conversation_id')?.trim()
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '25', 10) || 25),
  )

  if (conversationId) {
    const { data: conv } = await db
      .from('conversations')
      .select(
        'id, status, last_message_text, last_message_at, last_inbound_at, unread_count, contact_id, contacts(id, name, phone, email)',
      )
      .eq('id', conversationId)
      .eq('account_id', account.id)
      .maybeSingle()

    if (!conv) {
      return NextResponse.json(
        { error: 'Conversation not found.' },
        { status: 404 },
      )
    }

    const { data: messages } = await db
      .from('messages')
      .select(
        'id, sender_type, content_type, content_text, media_url, status, ai_generated, created_at',
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit)

    const lastInboundMs = conv.last_inbound_at
      ? Date.parse(conv.last_inbound_at)
      : 0

    return NextResponse.json({
      conversation: {
        ...conv,
        window_24h_open:
          lastInboundMs > 0 && Date.now() - lastInboundMs < WINDOW_24H_MS,
      },
      messages: (messages ?? []).reverse(),
    })
  }

  const { data: convs, error } = await db
    .from('conversations')
    .select(
      'id, status, last_message_text, last_message_at, last_inbound_at, unread_count, contact_id, contacts(id, name, phone, email)',
    )
    .eq('account_id', account.id)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit)

  if (error) {
    return NextResponse.json(
      { error: 'Failed to list conversations.' },
      { status: 500 },
    )
  }

  const now = Date.now()
  const serialized = (convs ?? []).map((c) => {
    const lastInboundMs = c.last_inbound_at ? Date.parse(c.last_inbound_at) : 0
    return {
      ...c,
      window_24h_open:
        lastInboundMs > 0 && now - lastInboundMs < WINDOW_24H_MS,
    }
  })

  return NextResponse.json({
    account_id: account.id,
    conversations: serialized,
  })
}
