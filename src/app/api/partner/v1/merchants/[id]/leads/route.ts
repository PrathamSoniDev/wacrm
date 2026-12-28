import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import {
  CONTACT_SELECT,
  ContactError,
  findOrCreateContact,
  resolveAuditUserId,
  serializeContact,
  setContactTags,
} from '@/lib/api/v1/contacts'

function normalizeE164(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/\D/g, '')
  }
  const digits = trimmed.replace(/\D/g, '')
  return digits ? `+${digits}` : ''
}

/**
 * GET /api/partner/v1/merchants/[id]/leads
 *
 * Paginated CRM contacts/leads endpoint with WatBot parity:
 * returns `leads` (with tags, custom_values, deals, notes), `available_tags`,
 * and `custom_fields`. Supports `?search=` and `?tag_id=`.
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
  const search = url.searchParams.get('search')?.trim() ?? ''
  const tagId = url.searchParams.get('tag_id')?.trim() ?? ''
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1)
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '50', 10) || 50),
  )
  const from = (page - 1) * limit
  const to = from + limit - 1

  let filterIds: string[] | null = null
  if (tagId) {
    const { data: tagLinks } = await db
      .from('contact_tags')
      .select('contact_id, tags!inner(account_id)')
      .eq('tag_id', tagId)
      .eq('tags.account_id', account.id)
    filterIds = ((tagLinks ?? []) as Array<{ contact_id: string }>).map((l) => l.contact_id)
    if (filterIds.length === 0) {
      const [availTagsRes, customFieldsRes] = await Promise.all([
        db.from('tags').select('id, name, color, created_at').eq('account_id', account.id).order('name'),
        db.from('custom_fields').select('id, field_name, field_type, field_options, created_at').eq('account_id', account.id).order('created_at'),
      ])
      return NextResponse.json({
        account_id: account.id,
        page,
        limit,
        total: 0,
        leads: [],
        available_tags: availTagsRes.data ?? [],
        custom_fields: customFieldsRes.data ?? [],
      })
    }
  }

  let query = db
    .from('contacts')
    .select(CONTACT_SELECT, { count: 'exact' })
    .eq('account_id', account.id)
    .order('updated_at', { ascending: false })
    .range(from, to)

  if (filterIds) {
    query = query.in('id', filterIds)
  }

  if (search) {
    const safe = search.replace(/[%_,]/g, '')
    if (safe) {
      query = query.or(
        `name.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%,company.ilike.%${safe}%`,
      )
    }
  }

  const [contactsRes, availTagsRes, customFieldsRes] = await Promise.all([
    query,
    db.from('tags').select('id, name, color, created_at').eq('account_id', account.id).order('name'),
    db.from('custom_fields').select('id, field_name, field_type, field_options, created_at').eq('account_id', account.id).order('created_at'),
  ])

  if (contactsRes.error) {
    return NextResponse.json({ error: 'Failed to list merchant leads.' }, { status: 500 })
  }

  const rows = (contactsRes.data ?? []) as Array<Record<string, unknown>>
  const contactIds = rows.map((r) => String(r.id))

  const [dealsRes, notesRes, customValsRes] =
    contactIds.length > 0
      ? await Promise.all([
          db
            .from('deals')
            .select('id, contact_id, title, value, status, stage_id, pipeline_stages(name, color)')
            .eq('account_id', account.id)
            .in('contact_id', contactIds)
            .order('created_at', { ascending: false }),
          db
            .from('contact_notes')
            .select('id, contact_id, note_text, created_at')
            .in('contact_id', contactIds)
            .order('created_at', { ascending: false }),
          db
            .from('contact_custom_values')
            .select('contact_id, custom_field_id, value')
            .in('contact_id', contactIds),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }]

  const dealsByContact = new Map<string, unknown[]>()
  for (const deal of (dealsRes.data ?? []) as Array<{ contact_id: string | null }>) {
    if (!deal.contact_id) continue
    const arr = dealsByContact.get(deal.contact_id) ?? []
    arr.push(deal)
    dealsByContact.set(deal.contact_id, arr)
  }

  const notesByContact = new Map<string, unknown[]>()
  for (const note of (notesRes.data ?? []) as Array<{ contact_id: string }>) {
    const arr = notesByContact.get(note.contact_id) ?? []
    if (arr.length < 5) arr.push(note)
    notesByContact.set(note.contact_id, arr)
  }

  const customValuesByContact = new Map<string, Record<string, string>>()
  for (const cv of (customValsRes.data ?? []) as Array<{
    contact_id: string
    custom_field_id: string
    value: string | null
  }>) {
    const map = customValuesByContact.get(cv.contact_id) ?? {}
    map[cv.custom_field_id] = cv.value ?? ''
    customValuesByContact.set(cv.contact_id, map)
  }

  const leads = rows.map((row) => {
    const serialized = serializeContact(row)
    return {
      ...serialized,
      deals: dealsByContact.get(serialized.id) ?? [],
      notes: notesByContact.get(serialized.id) ?? [],
      custom_values: customValuesByContact.get(serialized.id) ?? {},
    }
  })

  return NextResponse.json({
    account_id: account.id,
    page,
    limit,
    total: contactsRes.count ?? leads.length,
    leads,
    available_tags: availTagsRes.data ?? [],
    custom_fields: customFieldsRes.data ?? [],
  })
}

/**
 * POST /api/partner/v1/merchants/[id]/leads
 *
 * Creates a single contact OR bulk-imports up to 200 contacts (CSV import).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    contacts?: Array<{
      phone?: unknown
      name?: unknown
      email?: unknown
      company?: unknown
      tags?: unknown
    }>
    phone?: unknown
    name?: unknown
    email?: unknown
    company?: unknown
    tags?: unknown
    custom_values?: Record<string, unknown>
    note?: unknown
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
    action: 'partner.lead.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Created CRM lead (POST)',
  })

  const auditUserId = await resolveAuditUserId(db, account.id)

  // Bulk CSV import mode
  if (Array.isArray(body.contacts)) {
    const batch = body.contacts.slice(0, 200)
    let created = 0
    let updated = 0
    const errors: Array<{ index: number; phone: string; error: string }> = []

    for (let i = 0; i < batch.length; i++) {
      const item = batch[i]
      const phone = normalizeE164(item?.phone)
      if (!phone) {
        errors.push({ index: i, phone: String(item?.phone ?? ''), error: 'Invalid phone number.' })
        continue
      }
      try {
        const res = await findOrCreateContact(db, account.id, auditUserId, {
          phone,
          name: typeof item?.name === 'string' ? item.name.trim() || null : null,
          email: typeof item?.email === 'string' ? item.email.trim() || null : null,
          company: typeof item?.company === 'string' ? item.company.trim() || null : null,
        })
        if (res.created) created++
        else updated++
        if (Array.isArray(item?.tags) && item.tags.length > 0) {
          const cleanTags = item.tags
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim())
          if (cleanTags.length > 0) {
            await setContactTags(db, account.id, auditUserId, res.id, cleanTags)
          }
        }
      } catch (err) {
        errors.push({
          index: i,
          phone,
          error: err instanceof Error ? err.message : 'Import failed',
        })
      }
    }

    return NextResponse.json({
      imported: true,
      created,
      updated,
      failed: errors.length,
      errors: errors.slice(0, 20),
    })
  }

  // Single contact create mode
  const phone = normalizeE164(body.phone)
  if (!phone) {
    return NextResponse.json({ error: 'phone is required (include country code).' }, { status: 400 })
  }

  try {
    const res = await findOrCreateContact(db, account.id, auditUserId, {
      phone,
      name: typeof body.name === 'string' ? body.name.trim() || null : null,
      email: typeof body.email === 'string' ? body.email.trim() || null : null,
      company: typeof body.company === 'string' ? body.company.trim() || null : null,
    })

    if (Array.isArray(body.tags)) {
      const cleanTags = body.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
      await setContactTags(db, account.id, auditUserId, res.id, cleanTags)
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
        await db.from('contact_custom_values').delete().eq('contact_id', res.id).eq('custom_field_id', fieldId)
        if (strVal) {
          await db.from('contact_custom_values').insert({
            contact_id: res.id,
            custom_field_id: fieldId,
            value: strVal,
          })
        }
      }
    }

    if (typeof body.note === 'string' && body.note.trim()) {
      await db.from('contact_notes').insert({
        contact_id: res.id,
        account_id: account.id,
        user_id: auditUserId,
        note_text: body.note.trim(),
      })
    }

    const { data: full } = await db
      .from('contacts')
      .select(CONTACT_SELECT)
      .eq('id', res.id)
      .eq('account_id', account.id)
      .single()

    return NextResponse.json(
      {
        created: res.created,
        lead: serializeContact((full ?? {}) as Record<string, unknown>),
      },
      { status: res.created ? 201 : 200 },
    )
  } catch (err) {
    if (err instanceof ContactError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error('[partner/leads POST] error:', err)
    return NextResponse.json({ error: 'Failed to create contact.' }, { status: 500 })
  }
}
