import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

const WINDOW_24H_MS = 24 * 60 * 60 * 1000

function computeWindow(lastInboundAt: string | null | undefined, now: number) {
  const lastInboundMs = lastInboundAt ? Date.parse(lastInboundAt) : 0
  if (!lastInboundMs) {
    return {
      window_24h_open: false,
      window_expires_at: null,
      window_remaining_minutes: 0,
    }
  }
  const expiresMs = lastInboundMs + WINDOW_24H_MS
  const remainingMs = Math.max(0, expiresMs - now)
  return {
    window_24h_open: remainingMs > 0,
    window_expires_at: new Date(expiresMs).toISOString(),
    window_remaining_minutes: Math.floor(remainingMs / 60_000),
  }
}

/**
 * GET /api/partner/v1/merchants/[id]/conversations
 *
 * Lists conversations with full WatBot Inbox fields (`status`, `assigned_agent_id`,
 * `ai_autoreply_disabled`, `window_24h_open`, `window_expires_at`, `window_remaining_minutes`)
 * plus `team_members`. Supports `?status=all|open|pending|closed|unassigned` and `?search=`.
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
  const statusFilter = (url.searchParams.get('status') ?? 'all').trim().toLowerCase()
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase()
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '30', 10) || 30),
  )

  const now = Date.now()

  if (conversationId) {
    const { data: conv } = await db
      .from('conversations')
      .select(
        'id, status, assigned_agent_id, ai_autoreply_disabled, last_message_text, last_message_at, last_inbound_at, last_reply_at, unread_count, contact_id, contacts(id, name, phone, email)',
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

    const { data: messages, error: messagesErr } = await db
      .from('messages')
      .select(
        'id, sender_type, content_type, content_text, media_url, template_name, interactive_reply_id, error_title, status, ai_generated, created_at',
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (messagesErr) {
      console.error(
        '[partner conversations GET] messages query failed:',
        messagesErr,
      )
    }

    return NextResponse.json({
      conversation: {
        ...conv,
        ...computeWindow(conv.last_inbound_at, now),
      },
      messages: (messages ?? []).reverse(),
    })
  }

  let query = db
    .from('conversations')
    .select(
      'id, status, assigned_agent_id, ai_autoreply_disabled, last_message_text, last_message_at, last_inbound_at, last_reply_at, unread_count, contact_id, contacts(id, name, phone, email)',
    )
    .eq('account_id', account.id)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit)

  if (statusFilter === 'open' || statusFilter === 'pending' || statusFilter === 'closed') {
    query = query.eq('status', statusFilter)
  } else if (statusFilter === 'unassigned') {
    query = query.is('assigned_agent_id', null)
  }

  const [convsRes, membersRes] = await Promise.all([
    query,
    db
      .from('profiles')
      .select('user_id, full_name, avatar_url, account_role')
      .eq('account_id', account.id)
      .order('full_name', { ascending: true }),
  ])

  if (convsRes.error) {
    return NextResponse.json(
      { error: 'Failed to list conversations.' },
      { status: 500 },
    )
  }

  let rows = (convsRes.data ?? []) as Array<Record<string, unknown>>
  if (search) {
    rows = rows.filter((c) => {
      const contact = (Array.isArray(c.contacts) ? c.contacts[0] : c.contacts) as
        | { name?: string | null; phone?: string | null; email?: string | null }
        | null
      const haystack = [
        contact?.name ?? '',
        contact?.phone ?? '',
        contact?.email ?? '',
        String(c.last_message_text ?? ''),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(search)
    })
  }

  const serialized = rows.map((c) => ({
    ...c,
    ...computeWindow(c.last_inbound_at as string | null, now),
  }))

  return NextResponse.json({
    account_id: account.id,
    conversations: serialized,
    team_members: membersRes.data ?? [],
  })
}
