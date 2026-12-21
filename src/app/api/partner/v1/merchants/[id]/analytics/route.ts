import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/analytics
 *
 * Real-time merchant KPIs powering the native inside-BALLX overview tab.
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  const [
    contactsRes,
    convsRes,
    openConvsRes,
    msgsRes,
    autosRes,
    bcastsRes,
    waRes,
  ] = await Promise.all([
    db
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id),
    db
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id),
    db
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id)
      .eq('status', 'open'),
    db
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id)
      .gte('created_at', since30d),
    db
      .from('automations')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id)
      .eq('is_active', true),
    db
      .from('broadcasts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id),
    db
      .from('whatsapp_config')
      .select('status, display_phone_number, verified_name, connection_method')
      .eq('account_id', account.id)
      .maybeSingle(),
  ])

  return NextResponse.json({
    account_id: account.id,
    contacts_count: contactsRes.count ?? 0,
    conversations_count: convsRes.count ?? 0,
    open_conversations: openConvsRes.count ?? 0,
    messages_30d: msgsRes.count ?? 0,
    active_automations: autosRes.count ?? 0,
    broadcasts_count: bcastsRes.count ?? 0,
    ai_replies_used: account.ai_monthly_replies_used,
    ai_monthly_limit: account.ai_monthly_reply_limit,
    ai_extra_credits: account.ai_extra_credits,
    whatsapp_connected: waRes.data?.status === 'connected',
    display_phone_number: waRes.data?.display_phone_number ?? null,
    verified_name: waRes.data?.verified_name ?? null,
    connection_method: waRes.data?.connection_method ?? null,
  })
}
