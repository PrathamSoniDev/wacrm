import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

/**
 * GET /api/partner/v1/merchants/[id]/usage
 *
 * Returns current monthly AI quota consumption, WhatsApp connection status,
 * total contacts/leads, conversations, and recent message count.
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

  const thirtyDaysAgo = new Date(
    Date.now() - 30 * 24 * 60 * 60 * 1000,
  ).toISOString()

  const [waRes, leadsCountRes, convsCountRes, msgs30Res] = await Promise.all([
    db
      .from('whatsapp_config')
      .select(
        'status, phone_number_id, waba_id, display_phone_number, verified_name, connection_method, coexistence_enabled, connected_at',
      )
      .eq('account_id', account.id)
      .maybeSingle(),
    db
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id),
    db
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', account.id),
    db
      .from('messages')
      .select('id, conversations!inner(account_id)', {
        count: 'exact',
        head: true,
      })
      .eq('conversations.account_id', account.id)
      .gte('created_at', thirtyDaysAgo),
  ])

  const includedLimit = account.ai_monthly_reply_limit
  const extraCredits = account.ai_extra_credits ?? 0
  const used = account.ai_monthly_replies_used ?? 0
  const totalLimit =
    includedLimit === null ? null : includedLimit + extraCredits
  const remaining =
    totalLimit === null ? null : Math.max(0, totalLimit - used)

  return NextResponse.json({
    account_id: account.id,
    external_merchant_id: account.external_merchant_id,
    plan: account.partner_plan,
    status: account.partner_status,
    ai_quota: {
      period_start: account.ai_quota_period_start,
      included_limit: includedLimit,
      extra_credits: extraCredits,
      total_limit: totalLimit,
      used,
      remaining,
    },
    whatsapp: waRes.data ?? { status: 'disconnected' },
    metrics: {
      total_leads: leadsCountRes.count ?? 0,
      total_conversations: convsCountRes.count ?? 0,
      messages_last_30_days: msgs30Res.count ?? 0,
    },
  })
}
