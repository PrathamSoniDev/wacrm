import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import {
  CONTACT_SELECT,
  resolveAuditUserId,
  serializeContact,
  setContactTags,
} from '@/lib/api/v1/contacts'

/**
 * PATCH /api/partner/v1/merchants/[id]/leads/[leadId]
 *
 * Update contact attributes, replace tags (by tag ID or name), and/or append
 * an internal CRM note from the BALLX Dokan plugin.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; leadId: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, leadId } = await params
  let body: {
    name?: string
    email?: string
    company?: string
    tags?: string[]
    note?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data: existing } = await db
    .from('contacts')
    .select('id')
    .eq('id', leadId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Lead not found.' }, { status: 404 })
  }

  const updates: Record<string, unknown> = {}
  if (typeof body.name === 'string') updates.name = body.name.trim() || null
  if (typeof body.email === 'string') updates.email = body.email.trim() || null
  if (typeof body.company === 'string')
    updates.company = body.company.trim() || null

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date().toISOString()
    const { error: updErr } = await db
      .from('contacts')
      .update(updates)
      .eq('id', leadId)
      .eq('account_id', account.id)

    if (updErr) {
      return NextResponse.json(
        { error: 'Failed to update lead.' },
        { status: 500 },
      )
    }
  }

  const auditUserId = await resolveAuditUserId(db, account.id)

  if (Array.isArray(body.tags)) {
    const tagNames = body.tags
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim())
    await setContactTags(db, account.id, auditUserId, leadId, tagNames)
  }

  if (typeof body.note === 'string' && body.note.trim()) {
    await db.from('contact_notes').insert({
      contact_id: leadId,
      account_id: account.id,
      user_id: auditUserId,
      note_text: body.note.trim(),
    })
  }

  const { data: refreshed } = await db
    .from('contacts')
    .select(CONTACT_SELECT)
    .eq('id', leadId)
    .eq('account_id', account.id)
    .single()

  return NextResponse.json({
    lead: serializeContact((refreshed ?? {}) as Record<string, unknown>),
  })
}
