import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string }> }

const ALLOWED_RANGES = new Set([1, 7, 30, 90])
const WINDOW_24H_MS = 24 * 60 * 60 * 1000
const WINDOW_CLOSING_MS = 2 * 60 * 60 * 1000

/**
 * GET /api/partner/v1/merchants/[id]/analytics?range=1|7|30|90
 *
 * Full WatBot-parity dashboard metrics for the native inside-BALLX dashboard.
 * Keeps all v3 top-level keys intact for backward compatibility while adding
 * `attention`, `kpis`, `message_volume`, `reply_queue`, `pipeline_summary`,
 * `campaigns_summary`, and `recent_activity`.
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

  const url = new URL(request.url)
  const rawRange = Number.parseInt(url.searchParams.get('range') ?? '7', 10)
  const rangeDays = ALLOWED_RANGES.has(rawRange) ? rawRange : 7

  const now = Date.now()
  const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()
  const sinceRange = new Date(now - rangeDays * 24 * 60 * 60 * 1000).toISOString()
  const since24h = new Date(now - WINDOW_24H_MS).toISOString()

  const [
    contactsRes,
    convsRes,
    openConvsRes,
    msgs30dRes,
    autosRes,
    bcastsRes,
    waRes,
    templatesApprovedRes,
    convsRangeRes,
    openQueueRes,
    failedMsgsRes,
    msgsRangeRes,
    stagesRes,
    dealsRes,
    recentContactsRes,
    recentDealsRes,
    recentBcastsRes,
    recentInboundRes,
  ] = await Promise.all([
    db.from('contacts').select('id', { count: 'exact', head: true }).eq('account_id', account.id),
    db.from('conversations').select('id', { count: 'exact', head: true }).eq('account_id', account.id),
    db.from('conversations').select('id', { count: 'exact', head: true }).eq('account_id', account.id).eq('status', 'open'),
    db.from('messages').select('id, conversations!inner(account_id)', { count: 'exact', head: true }).eq('conversations.account_id', account.id).gte('created_at', since30d),
    db.from('automations').select('id', { count: 'exact', head: true }).eq('account_id', account.id).eq('is_active', true),
    db.from('broadcasts').select('id', { count: 'exact', head: true }).eq('account_id', account.id),
    db.from('whatsapp_config').select('status, display_phone_number, verified_name, connection_method').eq('account_id', account.id).maybeSingle(),
    db.from('message_templates').select('id', { count: 'exact', head: true }).eq('account_id', account.id).eq('status', 'APPROVED'),
    db.from('conversations').select('id, status, created_at, closed_at, assigned_agent_id, last_inbound_at, last_reply_at').eq('account_id', account.id).gte('created_at', sinceRange),
    db.from('conversations').select('id, status, assigned_agent_id, last_message_text, last_inbound_at, last_reply_at, contacts(name, phone)').eq('account_id', account.id).in('status', ['open', 'pending']).order('last_inbound_at', { ascending: true, nullsFirst: false }).limit(50),
    db.from('messages').select('id, conversations!inner(account_id)', { count: 'exact', head: true }).eq('conversations.account_id', account.id).eq('status', 'failed').gte('created_at', since24h),
    db.from('messages').select('sender_type, created_at, conversations!inner(account_id)').eq('conversations.account_id', account.id).gte('created_at', sinceRange).order('created_at', { ascending: true }).limit(2000),
    db.from('pipeline_stages').select('id, pipeline_id, name, color, position').eq('account_id', account.id).order('position', { ascending: true }),
    db.from('deals').select('id, stage_id, title, value, status, updated_at, created_at').eq('account_id', account.id).limit(500),
    db.from('contacts').select('id, name, phone, created_at').eq('account_id', account.id).order('created_at', { ascending: false }).limit(5),
    db.from('deals').select('id, title, status, updated_at').eq('account_id', account.id).order('updated_at', { ascending: false }).limit(5),
    db.from('broadcasts').select('id, name, status, total_recipients, delivered_count, read_count, created_at').eq('account_id', account.id).order('created_at', { ascending: false }).limit(10),
    db.from('messages').select('id, conversation_id, sender_type, content_text, created_at, conversations!inner(account_id)').eq('conversations.account_id', account.id).eq('sender_type', 'customer').order('created_at', { ascending: false }).limit(10),
  ])

  const openQueueRows = (openQueueRes.data ?? []) as Array<{
    id: string
    status: string
    assigned_agent_id: string | null
    last_message_text: string | null
    last_inbound_at: string | null
    last_reply_at: string | null
    contacts: { name: string | null; phone: string } | Array<{ name: string | null; phone: string }> | null
  }>

  const waitingRows = openQueueRows.filter((c) => {
    if (!c.last_inbound_at) return false
    if (!c.last_reply_at) return true
    return Date.parse(c.last_inbound_at) > Date.parse(c.last_reply_at)
  })

  const unassignedCount = openQueueRows.filter((c) => !c.assigned_agent_id).length
  const windowsClosing = openQueueRows.filter((c) => {
    if (!c.last_inbound_at) return false
    const expiresAt = Date.parse(c.last_inbound_at) + WINDOW_24H_MS
    const rem = expiresAt - now
    return rem > 0 && rem <= WINDOW_CLOSING_MS
  }).length

  const replyQueue = waitingRows.slice(0, 5).map((c) => {
    const contact = Array.isArray(c.contacts) ? c.contacts[0] : c.contacts
    const lastInboundMs = c.last_inbound_at ? Date.parse(c.last_inbound_at) : 0
    return {
      id: c.id,
      contact_name: contact?.name ?? null,
      contact_phone: contact?.phone ?? null,
      last_message_text: c.last_message_text ?? null,
      last_inbound_at: c.last_inbound_at,
      window_24h_open: lastInboundMs > 0 && now - lastInboundMs < WINDOW_24H_MS,
    }
  })

  // KPIs
  const convRangeRows = (convsRangeRes.data ?? []) as Array<{
    status: string
    closed_at: string | null
    last_inbound_at: string | null
    last_reply_at: string | null
  }>
  const newConversations = convRangeRows.length
  const resolvedConversations = convRangeRows.filter((c) => c.status === 'closed').length

  const replyDiffs: number[] = []
  for (const c of convRangeRows) {
    if (c.last_inbound_at && c.last_reply_at) {
      const diffMin = (Date.parse(c.last_reply_at) - Date.parse(c.last_inbound_at)) / 60_000
      if (diffMin >= 0 && diffMin <= 1440) replyDiffs.push(diffMin)
    }
  }
  replyDiffs.sort((a, b) => a - b)
  const medianFirstReplyMin =
    replyDiffs.length > 0
      ? Math.round(replyDiffs[Math.floor(replyDiffs.length / 2)] * 10) / 10
      : null

  // Message volume buckets
  const bucketMap = new Map<string, { date: string; label: string; incoming: number; outgoing: number }>()
  const numDays = Math.min(rangeDays, 14)
  for (let i = numDays - 1; i >= 0; i--) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000)
    const key = d.toISOString().slice(0, 10)
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    bucketMap.set(key, { date: key, label, incoming: 0, outgoing: 0 })
  }

  let totalIncoming = 0
  let totalOutgoing = 0
  for (const m of (msgsRangeRes.data ?? []) as Array<{ sender_type: string; created_at: string }>) {
    const key = String(m.created_at).slice(0, 10)
    const isIn = m.sender_type === 'customer'
    if (isIn) totalIncoming++
    else totalOutgoing++
    const bucket = bucketMap.get(key)
    if (bucket) {
      if (isIn) bucket.incoming++
      else bucket.outgoing++
    }
  }

  const series = Array.from(bucketMap.values())
  let busiestDay: { date: string; label: string; count: number } | null = null
  for (const pt of series) {
    const total = pt.incoming + pt.outgoing
    if (total > 0 && (!busiestDay || total > busiestDay.count)) {
      busiestDay = { date: pt.date, label: pt.label, count: total }
    }
  }

  // Pipeline summary & won deals
  const dealRows = (dealsRes.data ?? []) as Array<{
    id: string
    stage_id: string
    title: string
    value: number
    status: string | null
    updated_at: string
  }>
  const wonInRange = dealRows.filter(
    (d) => d.status === 'won' && d.updated_at >= sinceRange,
  )
  const lostInRange = dealRows.filter(
    (d) => d.status === 'lost' && d.updated_at >= sinceRange,
  )
  const openDeals = dealRows.filter((d) => !d.status || d.status === 'open')
  const openValue = openDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0)
  const dealsWonValue = wonInRange.reduce((sum, d) => sum + (Number(d.value) || 0), 0)
  const closedTotal = wonInRange.length + lostInRange.length
  const winRate = closedTotal > 0 ? Math.round((wonInRange.length / closedTotal) * 100) : null

  const stagesSummary = ((stagesRes.data ?? []) as Array<{ id: string; name: string; color: string }>).map(
    (st) => {
      const stDeals = openDeals.filter((d) => d.stage_id === st.id)
      return {
        id: st.id,
        name: st.name,
        color: st.color,
        count: stDeals.length,
        value: stDeals.reduce((s, d) => s + (Number(d.value) || 0), 0),
      }
    },
  )

  // Broadcast read rate
  const bcastRows = (recentBcastsRes.data ?? []) as Array<{
    id: string
    name: string
    status: string
    total_recipients: number
    delivered_count: number
    read_count: number
    created_at: string
  }>
  const totalDelivered = bcastRows.reduce((s, b) => s + (Number(b.delivered_count) || 0), 0)
  const totalRead = bcastRows.reduce((s, b) => s + (Number(b.read_count) || 0), 0)
  const broadcastReadRate =
    totalDelivered > 0 ? Math.round((totalRead / totalDelivered) * 100) : null

  // Recent activity feed (strictly account-scoped)
  const activity: Array<{
    id: string
    kind: 'message' | 'contact' | 'deal' | 'broadcast'
    text: string
    at: string
    ref_id?: string
  }> = []

  for (const m of (recentInboundRes.data ?? []) as Array<{
    id: string
    conversation_id: string
    content_text: string | null
    created_at: string
  }>) {
    activity.push({
      id: `msg-${m.id}`,
      kind: 'message',
      text: `Inbound message: ${(m.content_text ?? 'Media').slice(0, 60)}`,
      at: m.created_at,
      ref_id: m.conversation_id,
    })
  }
  for (const c of (recentContactsRes.data ?? []) as Array<{
    id: string
    name: string | null
    phone: string
    created_at: string
  }>) {
    activity.push({
      id: `contact-${c.id}`,
      kind: 'contact',
      text: `New contact: ${c.name || c.phone}`,
      at: c.created_at,
      ref_id: c.id,
    })
  }
  for (const d of (recentDealsRes.data ?? []) as Array<{
    id: string
    title: string
    status: string | null
    updated_at: string
  }>) {
    activity.push({
      id: `deal-${d.id}`,
      kind: 'deal',
      text: `Deal updated: ${d.title} (${d.status ?? 'open'})`,
      at: d.updated_at,
      ref_id: d.id,
    })
  }
  for (const b of bcastRows.slice(0, 5)) {
    activity.push({
      id: `bcast-${b.id}`,
      kind: 'broadcast',
      text: `Broadcast "${b.name}" — ${b.status} (${b.total_recipients})`,
      at: b.created_at,
      ref_id: b.id,
    })
  }
  activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return NextResponse.json({
    account_id: account.id,
    // v3 backward-compatible keys
    contacts_count: contactsRes.count ?? 0,
    conversations_count: convsRes.count ?? 0,
    open_conversations: openConvsRes.count ?? 0,
    messages_30d: msgs30dRes.count ?? 0,
    active_automations: autosRes.count ?? 0,
    broadcasts_count: bcastsRes.count ?? 0,
    ai_replies_used: account.ai_monthly_replies_used,
    ai_monthly_limit: account.ai_monthly_reply_limit,
    ai_extra_credits: account.ai_extra_credits,
    whatsapp_connected: waRes.data?.status === 'connected',
    display_phone_number: waRes.data?.display_phone_number ?? null,
    verified_name: waRes.data?.verified_name ?? null,
    connection_method: waRes.data?.connection_method ?? null,
    // v4 WatBot-parity dashboard fields
    range_days: rangeDays,
    attention: {
      waiting_reply: waitingRows.length,
      unassigned: unassignedCount,
      windows_closing: windowsClosing,
      failed_messages: failedMsgsRes.count ?? 0,
    },
    kpis: {
      new_conversations: newConversations,
      resolved_conversations: resolvedConversations,
      median_first_reply_min: medianFirstReplyMin,
      deals_won: wonInRange.length,
      deals_won_value: dealsWonValue,
      broadcast_read_rate: broadcastReadRate,
    },
    message_volume: {
      series,
      total_incoming: totalIncoming,
      total_outgoing: totalOutgoing,
      busiest_day: busiestDay,
    },
    reply_queue: replyQueue,
    pipeline_summary: {
      open_value: openValue,
      open_count: openDeals.length,
      win_rate: winRate,
      stages: stagesSummary,
    },
    campaigns_summary: {
      automations_active: autosRes.count ?? 0,
      templates_approved: templatesApprovedRes.count ?? 0,
      broadcasts_total: bcastsRes.count ?? 0,
      ai_replies_used: account.ai_monthly_replies_used,
      ai_monthly_limit: account.ai_monthly_reply_limit,
      ai_extra_credits: account.ai_extra_credits,
    },
    recent_activity: activity.slice(0, 10),
  })
}
