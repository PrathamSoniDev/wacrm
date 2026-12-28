import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import {
  CONTACT_SELECT,
  resolveAuditUserId,
  serializeContact,
  setContactTags,
} from '@/lib/api/v1/contacts'
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils'

/**
 * PATCH /api/partner/v1/merchants/[id]/leads/[leadId]
 *
 * Update contact attributes (name, phone, email, company), replace tags,
 * upsert custom_values, and/or append an internal CRM note.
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
    phone?: string
    email?: string
    company?: string
    tags?: string[]
    custom_values?: Record<string, unknown>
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

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.lead.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified CRM lead (PATCH)',
  })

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
  if (typeof body.company === 'string') updates.company = body.company.trim() || null
  if (typeof body.phone === 'string' && body.phone.trim()) {
    const raw = body.phone.trim()
    const normalizedInput = raw.startsWith('+') ? raw : `+${raw.replace(/\D/g, '')}`
    const parsed = parseInternationalPhone(normalizedInput)
    if (!parsed) {
      return NextResponse.json(
        { error: 'Invalid phone number. Include country code (e.g. +5511999990000).' },
        { status: 400 },
      )
    }
    updates.phone = parsed
  }

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date().toISOString()
    const { error: updErr } = await db
      .from('contacts')
      .update(updates)
      .eq('id', leadId)
      .eq('account_id', account.id)

    if (updErr) {
      return NextResponse.json({ error: 'Failed to update lead.' }, { status: 500 })
    }
  }

  const auditUserId = await resolveAuditUserId(db, account.id)

  if (Array.isArray(body.tags)) {
    const tagNames = body.tags
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim())
    await setContactTags(db, account.id, auditUserId, leadId, tagNames)
  }

  if (body.custom_values && typeof body.custom_values === 'object') {
    const { data: validFields } = await db
      .from('custom_fields')
      .select('id')
      .eq('account_id', account.id)
    const allowedFieldIds = new Set(((validFields ?? []) as Array<{ id: string }>).map((f) => f.id))
    for (const [fieldId, val] of Object.entries(body.custom_values)) {
      if (!allowedFieldIds.has(fieldId)) continue
      const strVal = val == null ? '' : String(val).trim()
      await db.from('contact_custom_values').delete().eq('contact_id', leadId).eq('custom_field_id', fieldId)
      if (strVal) {
        await db.from('contact_custom_values').insert({
          contact_id: leadId,
          custom_field_id: fieldId,
          value: strVal,
        })
      }
    }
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

/**
 * DELETE /api/partner/v1/merchants/[id]/leads/[leadId]
 *
 * Deletes a contact scoped strictly to the merchant workspace.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; leadId: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, leadId } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.lead.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified CRM lead (DELETE)',
  })

  const { data: existing } = await db
    .from('contacts')
    .select('id')
    .eq('id', leadId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Lead not found.' }, { status: 404 })
  }

  const { error } = await db
    .from('contacts')
    .delete()
    .eq('id', leadId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete contact.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, id: leadId })
}
