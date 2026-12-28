import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string; conversationId: string }> }

const VALID_STATUSES = new Set(['open', 'pending', 'closed'])

/**
 * PATCH /api/partner/v1/merchants/[id]/conversations/[conversationId]
 *
 * Updates conversation status, assigned agent, AI auto-reply pause flag, or read state.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, conversationId } = await params
  const body = (await request.json().catch(() => null)) as {
    status?: unknown
    assigned_agent_id?: unknown
    ai_autoreply_disabled?: unknown
    mark_read?: unknown
  } | null

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.conversation.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Updated conversation (PATCH)',
  })

  const { data: existing } = await db
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (typeof body.status === 'string') {
    const status = body.status.trim().toLowerCase()
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json(
        { error: 'status must be open, pending, or closed.' },
        { status: 400 },
      )
    }
    patch.status = status
    patch.closed_at = status === 'closed' ? new Date().toISOString() : null
  }

  if (body.assigned_agent_id === null || body.assigned_agent_id === '') {
    patch.assigned_agent_id = null
  } else if (typeof body.assigned_agent_id === 'string') {
    const agentId = body.assigned_agent_id.trim()
    const { data: member } = await db
      .from('profiles')
      .select('user_id')
      .eq('account_id', account.id)
      .eq('user_id', agentId)
      .maybeSingle()
    if (!member) {
      return NextResponse.json(
        { error: 'assigned_agent_id does not belong to this workspace.' },
        { status: 400 },
      )
    }
    patch.assigned_agent_id = agentId
  }

  if (typeof body.ai_autoreply_disabled === 'boolean') {
    patch.ai_autoreply_disabled = body.ai_autoreply_disabled
  }

  if (body.mark_read === true) {
    patch.unread_count = 0
  }

  const { data: updated, error } = await db
    .from('conversations')
    .update(patch)
    .eq('id', conversationId)
    .eq('account_id', account.id)
    .select(
      'id, status, assigned_agent_id, ai_autoreply_disabled, unread_count, closed_at, updated_at',
    )
    .single()

  if (error || !updated) {
    return NextResponse.json(
      { error: 'Failed to update conversation.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ conversation: updated })
}
