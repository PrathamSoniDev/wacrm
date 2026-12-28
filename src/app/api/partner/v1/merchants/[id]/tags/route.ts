import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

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
    .from('tags')
    .select('id, name, color, created_at')
    .eq('account_id', account.id)
    .order('name', { ascending: true })

  if (error) {
    return NextResponse.json({ error: 'Failed to list tags.' }, { status: 500 })
  }

  return NextResponse.json({ tags: data ?? [] })
}

export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    name?: unknown
    color?: unknown
  } | null
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 60) : ''
  const color =
    typeof body?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
      ? body.color.trim()
      : '#22c55e'

  if (!name) {
    return NextResponse.json({ error: 'name is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.tag.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed contact tag (POST)',
  })

  const auditUserId = await resolveAuditUserId(db, account.id)
  const { data, error } = await db
    .from('tags')
    .insert({
      account_id: account.id,
      user_id: auditUserId,
      name,
      color,
    })
    .select('id, name, color, created_at')
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'A tag with this name already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Failed to create tag.' }, { status: 500 })
  }

  return NextResponse.json({ tag: data }, { status: 201 })
}

export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let tagId = url.searchParams.get('tag_id')?.trim() ?? ''
  if (!tagId) {
    const body = (await request.json().catch(() => null)) as { tag_id?: unknown } | null
    tagId = typeof body?.tag_id === 'string' ? body.tag_id.trim() : ''
  }
  if (!tagId) {
    return NextResponse.json({ error: 'tag_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.tag.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed contact tag (DELETE)',
  })

  const { error } = await db
    .from('tags')
    .delete()
    .eq('id', tagId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete tag.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, tag_id: tagId })
}
