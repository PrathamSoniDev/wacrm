import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { CONTACT_SELECT, serializeContact } from '@/lib/api/v1/contacts'

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value)
  // Guard spreadsheet formula injection while keeping valid RFC-4180 quoting
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

/**
 * GET /api/partner/v1/merchants/[id]/export?format=csv|json
 *
 * Full merchant data export (contacts, tags, notes, deals) satisfying data
 * portability obligations in the WatBot x BALLX agreement.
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
  const format =
    url.searchParams.get('format')?.toLowerCase() === 'csv' ? 'csv' : 'json'

  const [contactsRes, dealsRes] = await Promise.all([
    db
      .from('contacts')
      .select(CONTACT_SELECT)
      .eq('account_id', account.id)
      .order('created_at', { ascending: true }),
    db
      .from('deals')
      .select('id, contact_id, title, value, currency, status, created_at')
      .eq('account_id', account.id)
      .order('created_at', { ascending: true }),
  ])

  const contactRows = (contactsRes.data ?? []) as Array<Record<string, unknown>>
  const contacts = contactRows.map((row) => serializeContact(row))

  if (format === 'csv') {
    const header = [
      'id',
      'name',
      'phone',
      'email',
      'company',
      'tags',
      'created_at',
    ].join(',')
    const lines = contacts.map((c) =>
      [
        csvEscape(c.id),
        csvEscape(c.name),
        csvEscape(c.phone),
        csvEscape(c.email),
        csvEscape(c.company),
        csvEscape(c.tags.map((t) => t.name).join('; ')),
        csvEscape(c.created_at),
      ].join(','),
    )
    const csv = [header, ...lines].join('\r\n')
    const slug = (account.external_merchant_id || account.id).replace(
      /[^a-zA-Z0-9_-]/g,
      '_',
    )
    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.data.exported',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'GET',
      path: `/api/partner/v1/merchants/${id}/export`,
      statusCode: 200,
      summary: `Exported ${contacts.length} contacts (CSV)`,
      metadata: { format: 'csv', contacts_count: contacts.length },
    })
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="watbot-export-${slug}.csv"`,
      },
    })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.data.exported',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'GET',
    path: `/api/partner/v1/merchants/${id}/export`,
    statusCode: 200,
    summary: `Exported ${contacts.length} contacts (JSON)`,
    metadata: { format: 'json', contacts_count: contacts.length },
  })

  return NextResponse.json({
    account_id: account.id,
    external_merchant_id: account.external_merchant_id,
    business_name: account.name,
    exported_at: new Date().toISOString(),
    contacts,
    deals: dealsRes.data ?? [],
  })
}
