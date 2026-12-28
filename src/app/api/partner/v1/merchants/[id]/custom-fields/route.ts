import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

const ALLOWED_TYPES = new Set(['text', 'number', 'date', 'select'])

export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('custom_fields')
    .select('id, field_name, field_type, field_options, created_at')
    .eq('account_id', account.id)
    .order('created_at', { ascending: true })

  if (error) {
    return NextResponse.json({ error: 'Failed to list custom fields.' }, { status: 500 })
  }

  return NextResponse.json({ custom_fields: data ?? [] })
}

export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    field_name?: unknown
    field_type?: unknown
    field_options?: unknown
  } | null

  const fieldName =
    typeof body?.field_name === 'string' ? body.field_name.trim().slice(0, 80) : ''
  const rawType = typeof body?.field_type === 'string' ? body.field_type.trim().toLowerCase() : 'text'
  const fieldType = ALLOWED_TYPES.has(rawType) ? rawType : 'text'

  if (!fieldName) {
    return NextResponse.json({ error: 'field_name is required.' }, { status: 400 })
  }

  const fieldOptions =
    body?.field_options && typeof body.field_options === 'object'
      ? body.field_options
      : null

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.custom_field.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed custom field (POST)',
  })

  const auditUserId = await resolveAuditUserId(db, account.id)
  const { data, error } = await db
    .from('custom_fields')
    .insert({
      account_id: account.id,
      user_id: auditUserId,
      field_name: fieldName,
      field_type: fieldType,
      field_options: fieldOptions,
    })
    .select('id, field_name, field_type, field_options, created_at')
    .single()

  if (error) {
    return NextResponse.json({ error: 'Failed to create custom field.' }, { status: 500 })
  }

  return NextResponse.json({ custom_field: data }, { status: 201 })
}

export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let fieldId = url.searchParams.get('field_id')?.trim() ?? ''
  if (!fieldId) {
    const body = (await request.json().catch(() => null)) as { field_id?: unknown } | null
    fieldId = typeof body?.field_id === 'string' ? body.field_id.trim() : ''
  }
  if (!fieldId) {
    return NextResponse.json({ error: 'field_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.custom_field.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed custom field (DELETE)',
  })

  const { error } = await db
    .from('custom_fields')
    .delete()
    .eq('id', fieldId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete custom field.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, field_id: fieldId })
}
