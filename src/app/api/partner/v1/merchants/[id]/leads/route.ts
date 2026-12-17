import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { CONTACT_SELECT, serializeContact } from '@/lib/api/v1/contacts'

/**
 * GET /api/partner/v1/merchants/[id]/leads
 *
 * Paginated CRM leads/contacts endpoint for Dokan Stage 1 CRM view.
 * Returns contacts with tags, active/latest deal stage, and recent notes.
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
  const page = Math.max(
    1,
    Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1,
  )
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '25', 10) || 25),
  )
  const from = (page - 1) * limit
  const to = from + limit - 1

  let query = db
    .from('contacts')
    .select(CONTACT_SELECT, { count: 'exact' })
    .eq('account_id', account.id)
    .order('updated_at', { ascending: false })
    .range(from, to)

  if (search) {
    const safe = search.replace(/[%_,]/g, '')
    if (safe) {
      query = query.or(
        `name.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%`,
      )
    }
  }

  const { data, count, error } = await query
  if (error) {
    return NextResponse.json(
      { error: 'Failed to list merchant leads.' },
      { status: 500 },
    )
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>
  const contactIds = rows.map((r) => String(r.id))

  const [dealsRes, notesRes] =
    contactIds.length > 0
      ? await Promise.all([
          db
            .from('deals')
            .select(
              'id, contact_id, title, value, status, stage_id, pipeline_stages(name, color)',
            )
            .eq('account_id', account.id)
            .in('contact_id', contactIds)
            .order('created_at', { ascending: false }),
          db
            .from('contact_notes')
            .select('id, contact_id, note_text, created_at')
            .in('contact_id', contactIds)
            .order('created_at', { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }]

  const dealsByContact = new Map<string, unknown[]>()
  for (const deal of (dealsRes.data ?? []) as Array<{
    contact_id: string | null
  }>) {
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

  const leads = rows.map((row) => {
    const serialized = serializeContact(row)
    return {
      ...serialized,
      deals: dealsByContact.get(serialized.id) ?? [],
      notes: notesByContact.get(serialized.id) ?? [],
    }
  })

  return NextResponse.json({
    account_id: account.id,
    page,
    limit,
    total: count ?? leads.length,
    leads,
  })
}
