import type { SupabaseClient } from '@supabase/supabase-js'

export const BALLX_PLAN_MRR_BRL: Record<string, number> = {
  internal_ballx: 0,
  founders: 149,
  founder: 149,
  starter: 149,
  standard: 299,
  growth: 299,
  pro: 499,
  enterprise: 599,
}

export const BALLX_ADDON_PRICE_BRL: Array<{ credits: number; priceBrl: number }> = [
  { credits: 1000, priceBrl: 39 },
  { credits: 2000, priceBrl: 69 },
  { credits: 3000, priceBrl: 99 },
  { credits: 10000, priceBrl: 249 },
]

export const SELL_TECH_REVENUE_SHARE = 0.35
export const BALLX_REVENUE_SHARE = 0.65

/** Blended Gemini 2.5 Flash-Lite estimate (~$0.20 per 1M tokens). */
export function estimateGeminiCostUsd(totalTokens: number): number {
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) return 0
  return Math.round((totalTokens / 1_000_000) * 0.2 * 10000) / 10000
}

export function estimatePlanPriceBrl(plan: string | null | undefined): number {
  if (!plan) return BALLX_PLAN_MRR_BRL.founders
  const normalized = plan.trim().toLowerCase()
  return normalized in BALLX_PLAN_MRR_BRL
    ? BALLX_PLAN_MRR_BRL[normalized]
    : BALLX_PLAN_MRR_BRL.founders
}

export function estimateCreditPackPriceBrl(credits: number): number {
  const exact = BALLX_ADDON_PRICE_BRL.find((p) => p.credits === credits)
  if (exact) return exact.priceBrl
  // Linear fallback ~R$ 0.035 / reply for custom packs
  return Math.round(credits * 0.035 * 100) / 100
}

export interface BallxAccountInput {
  id: string
  name: string
  external_merchant_id: string | null
  partner_plan: string | null
  partner_status: string | null
  ai_monthly_reply_limit: number | null
  ai_monthly_replies_used: number | null
  ai_extra_credits: number | null
  created_at: string
}

export interface BallxWhatsappInput {
  account_id: string
  status: string | null
  connection_method?: string | null
  coexistence_enabled?: boolean | null
  display_phone_number?: string | null
  verified_name?: string | null
}

export interface BallxCreditGrantInput {
  id: string
  account_id: string
  order_id: string
  credits: number
  pack_type: string | null
  expires_at: string
  created_at: string
}

export interface BallxWebhookDeliveryInput {
  id: string
  delivery_id: string
  account_id: string | null
  event_type: string
  status_code: number | null
  success: boolean
  error_message: string | null
  created_at: string
}

export interface BallxMerchantSummary {
  accountId: string
  externalMerchantId: string | null
  businessName: string
  plan: string
  status: string
  aiUsed: number
  aiLimit: number
  aiExtraCredits: number
  utilizationPct: number
  whatsappConnected: boolean
  connectionMethod: string
  coexistenceEnabled: boolean
  displayPhone: string | null
  leadsCount: number
  conversationsCount: number
  messagesWindow: number
  createdAt: string
}

export interface BallxAnalyticsSummary {
  migrationPending: boolean
  rangeDays: number
  totalMerchants: number
  activeMerchants: number
  suspendedMerchants: number
  canceledMerchants: number
  connectedWhatsapp: number
  embeddedSignupConnected: number
  coexistenceEnabled: number
  totalIncludedReplies: number
  totalExtraCredits: number
  totalAiLimit: number
  totalAiRepliesUsed: number
  aiUtilizationPct: number
  merchantsAt90Pct: number
  merchantsExhausted: number
  aiTokensWindow: number
  estimatedAiCostUsd: number
  internalBallxAccounts: number
  internalBallxAiTokensWindow: number
  internalBallxActualAiCostUsd: number
  totalLeads: number
  totalConversations: number
  messagesWindow: number
  estimatedPlanMrrBrl: number
  estimatedAddonBrl: number
  estimatedGrossBrl: number
  sellTechShare35Brl: number
  ballxShare65Brl: number
  webhooksTotal: number
  webhooksDelivered: number
  webhooksFailed: number
  webhookSuccessRatePct: number
  planBreakdown: Array<{ plan: string; count: number; mrrBrl: number }>
  merchants: BallxMerchantSummary[]
  recentCreditGrants: BallxCreditGrantInput[]
  recentWebhookDeliveries: BallxWebhookDeliveryInput[]
}

export function buildBallxAnalyticsSummary(input: {
  rangeDays: number
  migrationPending?: boolean
  accounts: BallxAccountInput[]
  whatsappConfigs: BallxWhatsappInput[]
  creditGrants: BallxCreditGrantInput[]
  webhookDeliveries: BallxWebhookDeliveryInput[]
  leadCountsByAccount: Map<string, number>
  convCountsByAccount: Map<string, number>
  msgCountsByAccount: Map<string, number>
  aiTokensWindow: number
  internalBallxAiTokensWindow?: number
}): BallxAnalyticsSummary {
  const waByAccount = new Map<string, BallxWhatsappInput>()
  for (const w of input.whatsappConfigs) {
    waByAccount.set(w.account_id, w)
  }

  let activeMerchants = 0
  let suspendedMerchants = 0
  let canceledMerchants = 0
  let connectedWhatsapp = 0
  let embeddedSignupConnected = 0
  let coexistenceEnabled = 0
  let totalIncludedReplies = 0
  let totalExtraCredits = 0
  let totalAiRepliesUsed = 0
  let merchantsAt90Pct = 0
  let merchantsExhausted = 0
  let estimatedPlanMrrBrl = 0
  let internalBallxAccounts = 0
  let totalLeads = 0
  let totalConversations = 0
  let messagesWindow = 0

  const planMap = new Map<string, { plan: string; count: number; mrrBrl: number }>()
  const merchants: BallxMerchantSummary[] = []

  for (const acct of input.accounts) {
    const status = acct.partner_status ?? 'active'
    const plan = acct.partner_plan ?? 'founders'
    const included = acct.ai_monthly_reply_limit ?? 0
    const extra = acct.ai_extra_credits ?? 0
    const effectiveLimit = included + extra
    const used = acct.ai_monthly_replies_used ?? 0
    const utilizationPct =
      effectiveLimit > 0 ? Math.min(100, Math.round((used / effectiveLimit) * 100)) : 0

    if (status === 'active') activeMerchants += 1
    else if (status === 'suspended') suspendedMerchants += 1
    else if (status === 'canceled') canceledMerchants += 1

    if (plan.trim().toLowerCase() === 'internal_ballx') {
      internalBallxAccounts += 1
    }

    if (status === 'active') {
      const planMrr = estimatePlanPriceBrl(plan)
      estimatedPlanMrrBrl += planMrr
      const bucket = planMap.get(plan) ?? { plan, count: 0, mrrBrl: 0 }
      bucket.count += 1
      bucket.mrrBrl += planMrr
      planMap.set(plan, bucket)
    } else {
      const bucket = planMap.get(plan) ?? { plan, count: 0, mrrBrl: 0 }
      bucket.count += 1
      planMap.set(plan, bucket)
    }

    totalIncludedReplies += included
    totalExtraCredits += extra
    totalAiRepliesUsed += used

    if (effectiveLimit > 0) {
      if (used >= effectiveLimit) merchantsExhausted += 1
      else if (used * 100 >= effectiveLimit * 90) merchantsAt90Pct += 1
    }

    const wa = waByAccount.get(acct.id)
    const waConnected = wa?.status === 'connected'
    const connectionMethod = wa?.connection_method ?? 'manual'
    const coexistence = wa?.coexistence_enabled === true

    if (waConnected) connectedWhatsapp += 1
    if (waConnected && connectionMethod === 'embedded_signup') embeddedSignupConnected += 1
    if (coexistence) coexistenceEnabled += 1

    const leadsCount = input.leadCountsByAccount.get(acct.id) ?? 0
    const conversationsCount = input.convCountsByAccount.get(acct.id) ?? 0
    const msgs = input.msgCountsByAccount.get(acct.id) ?? 0

    totalLeads += leadsCount
    totalConversations += conversationsCount
    messagesWindow += msgs

    merchants.push({
      accountId: acct.id,
      externalMerchantId: acct.external_merchant_id,
      businessName: acct.name,
      plan,
      status,
      aiUsed: used,
      aiLimit: effectiveLimit,
      aiExtraCredits: extra,
      utilizationPct,
      whatsappConnected: waConnected,
      connectionMethod,
      coexistenceEnabled: coexistence,
      displayPhone: wa?.display_phone_number ?? null,
      leadsCount,
      conversationsCount,
      messagesWindow: msgs,
      createdAt: acct.created_at,
    })
  }

  let estimatedAddonBrl = 0
  for (const grant of input.creditGrants) {
    // Welcome packs still earn Sell Tech its 35% commission per agreement
    estimatedAddonBrl += estimateCreditPackPriceBrl(grant.credits)
  }

  const estimatedGrossBrl =
    Math.round((estimatedPlanMrrBrl + estimatedAddonBrl) * 100) / 100
  const sellTechShare35Brl =
    Math.round(estimatedGrossBrl * SELL_TECH_REVENUE_SHARE * 100) / 100
  const ballxShare65Brl =
    Math.round(estimatedGrossBrl * BALLX_REVENUE_SHARE * 100) / 100

  const totalAiLimit = totalIncludedReplies + totalExtraCredits
  const aiUtilizationPct =
    totalAiLimit > 0
      ? Math.min(100, Math.round((totalAiRepliesUsed / totalAiLimit) * 100))
      : 0

  const webhooksTotal = input.webhookDeliveries.length
  const webhooksDelivered = input.webhookDeliveries.filter((d) => d.success).length
  const webhooksFailed = webhooksTotal - webhooksDelivered
  const webhookSuccessRatePct =
    webhooksTotal > 0 ? Math.round((webhooksDelivered / webhooksTotal) * 100) : 100

  return {
    migrationPending: Boolean(input.migrationPending),
    rangeDays: input.rangeDays,
    totalMerchants: input.accounts.length,
    activeMerchants,
    suspendedMerchants,
    canceledMerchants,
    connectedWhatsapp,
    embeddedSignupConnected,
    coexistenceEnabled,
    totalIncludedReplies,
    totalExtraCredits,
    totalAiLimit,
    totalAiRepliesUsed,
    aiUtilizationPct,
    merchantsAt90Pct,
    merchantsExhausted,
    aiTokensWindow: input.aiTokensWindow,
    estimatedAiCostUsd: estimateGeminiCostUsd(input.aiTokensWindow),
    internalBallxAccounts,
    internalBallxAiTokensWindow: input.internalBallxAiTokensWindow ?? 0,
    internalBallxActualAiCostUsd: estimateGeminiCostUsd(
      input.internalBallxAiTokensWindow ?? 0,
    ),
    totalLeads,
    totalConversations,
    messagesWindow,
    estimatedPlanMrrBrl: Math.round(estimatedPlanMrrBrl * 100) / 100,
    estimatedAddonBrl: Math.round(estimatedAddonBrl * 100) / 100,
    estimatedGrossBrl,
    sellTechShare35Brl,
    ballxShare65Brl,
    webhooksTotal,
    webhooksDelivered,
    webhooksFailed,
    webhookSuccessRatePct,
    planBreakdown: [...planMap.values()].sort((a, b) => b.count - a.count),
    merchants,
    recentCreditGrants: input.creditGrants.slice(0, 20),
    recentWebhookDeliveries: input.webhookDeliveries.slice(0, 25),
  }
}

/**
 * Query live BALLX partnership analytics using the service-role admin client.
 * Never throws when migration 064 has not been applied yet on a target DB.
 */
export async function loadBallxAnalytics(
  admin: SupabaseClient,
  rangeDays = 30,
): Promise<BallxAnalyticsSummary> {
  const sinceIso = new Date(
    Date.now() - rangeDays * 24 * 60 * 60 * 1000,
  ).toISOString()

  const { data: accountsData, error: acctErr } = await admin
    .from('accounts')
    .select(
      'id, name, external_merchant_id, partner_plan, partner_status, ai_monthly_reply_limit, ai_monthly_replies_used, ai_extra_credits, created_at',
    )
    .eq('partner_source', 'ballx')
    .order('created_at', { ascending: false })
    .limit(2000)

  if (acctErr) {
    return buildBallxAnalyticsSummary({
      rangeDays,
      migrationPending: true,
      accounts: [],
      whatsappConfigs: [],
      creditGrants: [],
      webhookDeliveries: [],
      leadCountsByAccount: new Map(),
      convCountsByAccount: new Map(),
      msgCountsByAccount: new Map(),
      aiTokensWindow: 0,
    })
  }

  const accounts = (accountsData ?? []) as BallxAccountInput[]
  const accountIds = accounts.map((a) => a.id)

  if (accountIds.length === 0) {
    const { data: deliveries } = await admin
      .from('partner_webhook_deliveries')
      .select(
        'id, delivery_id, account_id, event_type, status_code, success, error_message, created_at',
      )
      .eq('partner_source', 'ballx')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(200)

    return buildBallxAnalyticsSummary({
      rangeDays,
      accounts: [],
      whatsappConfigs: [],
      creditGrants: [],
      webhookDeliveries: (deliveries ?? []) as BallxWebhookDeliveryInput[],
      leadCountsByAccount: new Map(),
      convCountsByAccount: new Map(),
      msgCountsByAccount: new Map(),
      aiTokensWindow: 0,
    })
  }

  const [waRes, grantsRes, webhooksRes, leadsRes, convsRes, msgsRes, aiRes] =
    await Promise.all([
      admin
        .from('whatsapp_config')
        .select(
          'account_id, status, connection_method, coexistence_enabled, display_phone_number, verified_name',
        )
        .in('account_id', accountIds),
      admin
        .from('partner_ai_credit_grants')
        .select('id, account_id, order_id, credits, pack_type, expires_at, created_at')
        .eq('partner_source', 'ballx')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(500),
      admin
        .from('partner_webhook_deliveries')
        .select(
          'id, delivery_id, account_id, event_type, status_code, success, error_message, created_at',
        )
        .eq('partner_source', 'ballx')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(500),
      admin
        .from('contacts')
        .select('account_id')
        .in('account_id', accountIds)
        .limit(50000),
      admin
        .from('conversations')
        .select('id, account_id')
        .in('account_id', accountIds)
        .limit(50000),
      admin
        .from('messages')
        .select('conversation_id, conversations!inner(account_id)')
        .in('conversations.account_id', accountIds)
        .gte('created_at', sinceIso)
        .limit(50000),
      admin
        .from('ai_usage_log')
        .select('account_id, total_tokens')
        .in('account_id', accountIds)
        .gte('created_at', sinceIso)
        .limit(20000),
    ])

  const leadCountsByAccount = new Map<string, number>()
  for (const row of (leadsRes.data ?? []) as Array<{ account_id: string }>) {
    leadCountsByAccount.set(
      row.account_id,
      (leadCountsByAccount.get(row.account_id) ?? 0) + 1,
    )
  }

  const convCountsByAccount = new Map<string, number>()
  for (const row of (convsRes.data ?? []) as Array<{ account_id: string }>) {
    convCountsByAccount.set(
      row.account_id,
      (convCountsByAccount.get(row.account_id) ?? 0) + 1,
    )
  }

  const msgCountsByAccount = new Map<string, number>()
  for (const row of (msgsRes.data ?? []) as Array<{
    conversations?: { account_id?: string } | Array<{ account_id?: string }>
  }>) {
    const conv = Array.isArray(row.conversations)
      ? row.conversations[0]
      : row.conversations
    const aid = conv?.account_id
    if (aid) {
      msgCountsByAccount.set(aid, (msgCountsByAccount.get(aid) ?? 0) + 1)
    }
  }

  const internalBallxAccountIds = new Set(
    accounts
      .filter((a) => (a.partner_plan ?? '').trim().toLowerCase() === 'internal_ballx')
      .map((a) => a.id),
  )

  let aiTokensWindow = 0
  let internalBallxAiTokensWindow = 0
  for (const r of (aiRes.data ?? []) as Array<{
    account_id?: string
    total_tokens?: number | null
  }>) {
    const tokens = r.total_tokens ?? 0
    aiTokensWindow += tokens
    if (r.account_id && internalBallxAccountIds.has(r.account_id)) {
      internalBallxAiTokensWindow += tokens
    }
  }

  return buildBallxAnalyticsSummary({
    rangeDays,
    accounts,
    whatsappConfigs: (waRes.data ?? []) as BallxWhatsappInput[],
    creditGrants: (grantsRes.data ?? []) as BallxCreditGrantInput[],
    webhookDeliveries: (webhooksRes.data ?? []) as BallxWebhookDeliveryInput[],
    leadCountsByAccount,
    convCountsByAccount,
    msgCountsByAccount,
    aiTokensWindow,
    internalBallxAiTokensWindow,
  })
}
