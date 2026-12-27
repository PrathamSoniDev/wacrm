import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { loadAiConfig } from '@/lib/ai/config'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { generateReply } from '@/lib/ai/generate'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { logAiUsage } from '@/lib/ai/usage'
import type { ChatMessage, GeminiToolRuntime } from '@/lib/ai/types'
import { formatUserFriendlyAiError } from '@/lib/ai/user-errors'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { getCanonicalUrl } from '@/lib/brand'
import { evaluateAccountAccess } from '@/lib/billing/subscription'
import {
  buildBallxSalesSystemInstruction,
  createBallxCatalogToolRuntime,
  isBusinessCatalogPlan,
  resolveCatalogConfig,
} from '@/lib/partner/ballx-catalog-api'
import {
  buildExternalWooSystemInstruction,
  executeExternalWooTool,
  EXTERNAL_WOO_TOOL_DECLARATIONS,
  resolveExternalWooConfig,
} from '@/lib/partner/external-woo-tools'
import { normalizeVerifiedPhone } from '@/lib/partner/ballx-store-tools'
import { emitPartnerWebhook } from '@/lib/partner/webhooks'

const BRANDING = {
  text: 'Powered by WatBot • Sell Tech',
  url: getCanonicalUrl('/'),
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-WatBot-Widget-Key',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

export function isOriginAllowed(
  originHeader: string | null,
  allowedDomains: string[],
): boolean {
  if (!allowedDomains.length) return false
  if (allowedDomains.some((d) => d.trim() === '*')) return true
  if (!originHeader) return false
  let hostname = ''
  try {
    hostname = new URL(originHeader).hostname.toLowerCase()
  } catch {
    return false
  }
  if (!hostname) return false

  return allowedDomains.some((entry) => {
    const clean = entry.trim().toLowerCase()
    if (!clean) return false
    if (clean.startsWith('*.')) {
      const base = clean.slice(2)
      return hostname === base || hostname.endsWith(`.${base}`)
    }
    return hostname === clean
  })
}

interface WidgetAccountRow {
  id: string
  name: string
  owner_user_id?: string | null
  status?: string | null
  partner_source: string | null
  external_merchant_id?: string | null
  partner_plan?: string | null
  partner_status?: string | null
  subscription_plan?: string | null
  subscription_status?: string | null
  subscription_ends_at?: string | null
  ai_monthly_reply_limit?: number | null
  locale?: string | null
  partner_config: Record<string, unknown> | null
}

async function resolveAccountByWidgetKey(
  widgetKey: string,
): Promise<WidgetAccountRow | null> {
  if (!widgetKey) return null
  const db = supabaseAdmin()

  if (widgetKey.startsWith('bxw_pub_')) {
    const { data } = await db
      .from('accounts')
      .select(
        'id, name, owner_user_id, partner_source, external_merchant_id, partner_plan, partner_status, ai_monthly_reply_limit, locale, partner_config',
      )
      .eq('partner_source', 'ballx')
      .filter('partner_config->>external_widget_key', 'eq', widgetKey)
      .maybeSingle()

    return (data as WidgetAccountRow | null) ?? null
  }

  if (widgetKey.startsWith('wb_pub_')) {
    const { data } = await db
      .from('accounts')
      .select(
        'id, name, owner_user_id, status, partner_source, subscription_plan, subscription_status, subscription_ends_at, locale, partner_config',
      )
      .is('partner_source', null)
      .filter('partner_config->>external_widget_key', 'eq', widgetKey)
      .maybeSingle()

    return (data as WidgetAccountRow | null) ?? null
  }

  return null
}

function buildHandoffUrl(partnerCfg: Record<string, unknown>): string | null {
  const raw =
    typeof partnerCfg.whatsapp_handoff_number === 'string'
      ? partnerCfg.whatsapp_handoff_number
      : typeof partnerCfg.ballx_phone === 'string'
        ? partnerCfg.ballx_phone
        : ''
  const digits = normalizeVerifiedPhone(raw)
  return digits.length >= 8 ? `https://wa.me/${digits}` : null
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin')
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) })
}

/**
 * GET /api/partner/v1/webchat/public?key=bxw_pub_...|wb_pub_...
 * Returns public safe styling & greeting metadata for the embedded widget.
 */
export async function GET(request: Request) {
  const origin = request.headers.get('origin')
  const key = new URL(request.url).searchParams.get('key')?.trim() ?? ''
  if (!key) {
    return NextResponse.json(
      { error: 'Widget key required.' },
      { status: 400, headers: corsHeaders(null) },
    )
  }

  const account = await resolveAccountByWidgetKey(key)
  if (!account) {
    return NextResponse.json(
      { error: 'Invalid widget key.' },
      { status: 404, headers: corsHeaders(null) },
    )
  }

  const cfg = (account.partner_config ?? {}) as Record<string, unknown>
  const domains = Array.isArray(cfg.external_widget_domains)
    ? cfg.external_widget_domains.filter((d): d is string => typeof d === 'string')
    : []

  if (!isOriginAllowed(origin, domains)) {
    return NextResponse.json(
      { error: 'Origin not allowed.', code: 'origin_not_allowed' },
      { status: 403, headers: corsHeaders(null) },
    )
  }

  const isCore = account.partner_source == null

  if (!isCore) {
    if (!isBusinessCatalogPlan(account.partner_plan)) {
      return NextResponse.json(
        { error: 'Business plan required.', code: 'plan_upgrade_required' },
        { status: 403, headers: corsHeaders(origin) },
      )
    }
    if (
      !cfg.external_widget_enabled ||
      account.partner_status === 'suspended' ||
      account.partner_status === 'canceled'
    ) {
      return NextResponse.json(
        { enabled: false },
        { status: 200, headers: corsHeaders(origin) },
      )
    }
  } else {
    const access = evaluateAccountAccess(account)
    if (
      !cfg.external_widget_enabled ||
      account.status === 'suspended' ||
      access.blocked
    ) {
      return NextResponse.json(
        { enabled: false },
        { status: 200, headers: corsHeaders(origin) },
      )
    }
  }

  const defaultTitle = isCore ? `${account.name} Support` : 'Atendimento Online'
  const defaultSubtitle = isCore ? 'Instant AI & WhatsApp help' : 'Respostas rápidas em tempo real'
  const defaultGreeting = isCore
    ? 'Hi! How can we help you today?'
    : 'Olá! Como posso ajudar você hoje?'

  return NextResponse.json(
    {
      enabled: true,
      mode: cfg.external_widget_mode === 'whatsapp_only' ? 'whatsapp_only' : 'ai_chat',
      title:
        typeof cfg.external_widget_title === 'string' && cfg.external_widget_title.trim()
          ? cfg.external_widget_title
          : defaultTitle,
      subtitle:
        typeof cfg.external_widget_subtitle === 'string' && cfg.external_widget_subtitle.trim()
          ? cfg.external_widget_subtitle
          : defaultSubtitle,
      greeting:
        typeof cfg.external_widget_greeting === 'string' && cfg.external_widget_greeting.trim()
          ? cfg.external_widget_greeting
          : defaultGreeting,
      accent_color:
        typeof cfg.external_widget_accent === 'string'
          ? cfg.external_widget_accent
          : '#00C875',
      position: cfg.external_widget_position === 'left' ? 'left' : 'right',
      ...(typeof cfg.external_widget_launcher === 'string' && cfg.external_widget_launcher.trim()
        ? { launcher_label: cfg.external_widget_launcher.trim() }
        : isCore
          ? { launcher_label: 'Chat with us' }
          : {}),
      ...(typeof cfg.external_widget_placeholder === 'string' &&
      cfg.external_widget_placeholder.trim()
        ? { placeholder: cfg.external_widget_placeholder.trim() }
        : isCore
          ? { placeholder: 'Type your message...' }
          : {}),
      ...(typeof cfg.external_widget_handoff_label === 'string' &&
      cfg.external_widget_handoff_label.trim()
        ? { handoff_label: cfg.external_widget_handoff_label.trim() }
        : isCore
          ? { handoff_label: 'Continue on WhatsApp ↗' }
          : {}),
      ...(isCore ? { thinking_label: 'Thinking...' } : {}),
      whatsapp_handoff_url: buildHandoffUrl(cfg),
      branding: BRANDING,
    },
    { status: 200, headers: corsHeaders(origin) },
  )
}

/**
 * POST /api/partner/v1/webchat/public
 * Unified external website chat for BOTH BALLX Business merchants (`bxw_pub_`)
 * and Core WatBot SaaS workspaces (`wb_pub_`).
 */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  const body = (await request.json().catch(() => null)) as {
    widget_key?: unknown
    session_id?: unknown
    message?: unknown
    history?: unknown
    page_url?: unknown
  } | null

  const headerKey = request.headers.get('x-watbot-widget-key')?.trim() ?? ''
  const widgetKey =
    headerKey || (typeof body?.widget_key === 'string' ? body.widget_key.trim() : '')
  const sessionId =
    typeof body?.session_id === 'string' ? body.session_id.trim().slice(0, 128) : ''
  const message =
    typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : ''

  if (!widgetKey || !sessionId || !message) {
    return NextResponse.json(
      { error: 'widget_key, session_id, and message are required.' },
      { status: 400, headers: corsHeaders(null) },
    )
  }

  const account = await resolveAccountByWidgetKey(widgetKey)
  if (!account) {
    return NextResponse.json(
      { error: 'Invalid widget key.' },
      { status: 401, headers: corsHeaders(null) },
    )
  }

  const cfg = (account.partner_config ?? {}) as Record<string, unknown>
  const domains = Array.isArray(cfg.external_widget_domains)
    ? cfg.external_widget_domains.filter((d): d is string => typeof d === 'string')
    : []

  if (!isOriginAllowed(origin, domains)) {
    return NextResponse.json(
      { error: 'Origin not allowed.', code: 'origin_not_allowed' },
      { status: 403, headers: corsHeaders(null) },
    )
  }

  const isCore = account.partner_source == null

  if (!isCore) {
    if (!isBusinessCatalogPlan(account.partner_plan)) {
      return NextResponse.json(
        { error: 'Business plan required.', code: 'plan_upgrade_required' },
        { status: 403, headers: corsHeaders(origin) },
      )
    }
    if (account.partner_status === 'suspended' || account.partner_status === 'canceled') {
      return NextResponse.json(
        { error: 'Atendimento temporariamente indisponível.', code: 'workspace_inactive' },
        { status: 403, headers: corsHeaders(origin) },
      )
    }
  } else {
    const access = evaluateAccountAccess(account)
    if (account.status === 'suspended' || access.blocked) {
      return NextResponse.json(
        {
          error: 'Chat widget paused until the workspace subscription is renewed.',
          code: access.status === 'trial_expired' ? 'trial_expired' : 'workspace_inactive',
        },
        { status: 403, headers: corsHeaders(origin) },
      )
    }
  }

  if (!cfg.external_widget_enabled) {
    return NextResponse.json(
      {
        error: isCore ? 'Website widget is disabled.' : 'Chat externo desativado pelo lojista.',
        code: 'widget_disabled',
      },
      { status: 403, headers: corsHeaders(origin) },
    )
  }

  const rl = checkRateLimit(
    `ext-webchat:${account.id}:${sessionId}`,
    RATE_LIMITS.aiAutoReplyAccount,
  )
  if (!rl.success) {
    return NextResponse.json(
      {
        error: isCore
          ? 'Too many messages. Please wait a few seconds.'
          : 'Muitas mensagens seguidas. Aguarde alguns segundos.',
      },
      { status: 429, headers: corsHeaders(origin) },
    )
  }

  const db = supabaseAdmin()
  const aiConfig = await loadAiConfig(db, account.id)
  if (!aiConfig) {
    if (isCore) {
      return NextResponse.json(
        {
          reply:
            'Our automated assistant is getting ready. Please click the WhatsApp button below to chat directly with our team.',
          handoff: true,
          whatsapp_handoff_url: buildHandoffUrl(cfg),
          branding: BRANDING,
        },
        { status: 200, headers: corsHeaders(origin) },
      )
    }
    return NextResponse.json(
      { error: 'Assistente ainda não configurado para esta loja.' },
      { status: 503, headers: corsHeaders(origin) },
    )
  }

  // Consume shared monthly AI quota for partner-managed accounts
  if (!isCore && typeof account.ai_monthly_reply_limit === 'number') {
    const { data: quotaRows, error: quotaErr } = await db.rpc(
      'consume_partner_ai_reply',
      { p_account_id: account.id },
    )
    if (quotaErr) {
      return NextResponse.json(
        { error: 'Erro ao validar cota de respostas.' },
        { status: 500, headers: corsHeaders(origin) },
      )
    }
    const quota = Array.isArray(quotaRows) ? quotaRows[0] : quotaRows
    if (quota?.crossed_90 && account.partner_source) {
      await emitPartnerWebhook(db, {
        partnerSource: account.partner_source,
        accountId: account.id,
        eventType: 'usage.threshold_90',
        data: {
          external_merchant_id: account.external_merchant_id,
          used: quota.used,
          limit: quota.total_limit,
          channel: 'external_web',
        },
      })
    }
    if (quota?.just_exhausted && account.partner_source) {
      await emitPartnerWebhook(db, {
        partnerSource: account.partner_source,
        accountId: account.id,
        eventType: 'usage.exhausted',
        data: {
          external_merchant_id: account.external_merchant_id,
          used: quota.used,
          limit: quota.total_limit,
          channel: 'external_web',
        },
      })
    }
    if (!quota?.allowed) {
      return NextResponse.json(
        {
          error: 'Limite mensal de respostas automáticas atingido.',
          code: 'quota_exhausted',
        },
        { status: 429, headers: corsHeaders(origin) },
      )
    }
  }

  const knowledge = await retrieveKnowledge(db, account.id, aiConfig, message)
  let systemPrompt = buildSystemPrompt({
    userPrompt: aiConfig.systemPrompt,
    mode: 'auto_reply',
    knowledge,
  })
  if (isCore) {
    systemPrompt +=
      `\n\nChannel context: external_web (embedded chat widget on the website of ${account.name}). Answer concisely, helpfully, and in the visitor's language.`
  } else {
    systemPrompt +=
      '\n\nChannel context: external_web (chat embedado no site próprio do lojista). Responda em português brasileiro de forma clara, objetiva e prestativa. Todo o catálogo, carrinho passo a passo e link de checkout funcionam exclusivamente pela loja do lojista na BALLX (ballx.store).'
  }

  const pageUrl = typeof body?.page_url === 'string' ? body.page_url.trim().slice(0, 300) : ''
  if (pageUrl) {
    systemPrompt += `\nVisitor current page URL (reference only): ${pageUrl}`
  }

  // Partner-only catalog/cart/woo runtimes
  const runtimes: GeminiToolRuntime[] = []
  if (!isCore) {
    const merchantVendorId =
      typeof cfg.ballx_vendor_id === 'number' && cfg.ballx_vendor_id > 0
        ? Math.floor(cfg.ballx_vendor_id)
        : typeof cfg.ballx_vendor_id === 'string' && /^\d+$/.test(cfg.ballx_vendor_id)
          ? parseInt(cfg.ballx_vendor_id, 10)
          : 0
    const catalogCfg = resolveCatalogConfig(cfg)
    if (merchantVendorId > 0 && catalogCfg) {
      runtimes.push(
        createBallxCatalogToolRuntime({
          cfg: catalogCfg,
          vendorId: merchantVendorId,
          plan: account.partner_plan,
          cartSession: { db, accountId: account.id, sessionKey: `ext:${sessionId}` },
        }),
      )
      systemPrompt += `\n\n${buildBallxSalesSystemInstruction(account.partner_plan)}`
    }

    const wooCfg = resolveExternalWooConfig(cfg)
    if (wooCfg) {
      runtimes.push({
        declarations: EXTERNAL_WOO_TOOL_DECLARATIONS,
        maxHops: 4,
        execute: (name, args) => executeExternalWooTool(name, args, wooCfg),
      })
      systemPrompt += `\n\n${buildExternalWooSystemInstruction()}`
    }
  }

  const combinedTools: GeminiToolRuntime | undefined =
    runtimes.length === 0
      ? undefined
      : runtimes.length === 1
        ? runtimes[0]
        : {
            declarations: runtimes.flatMap((r) => r.declarations),
            maxHops: 4,
            execute: async (name, args) => {
              const target = runtimes.find((r) =>
                r.declarations.some((d) => d.name === name),
              )
              if (!target) return { ok: false, error: 'unknown_tool' }
              return target.execute(name, args)
            },
          }

  const rawHistory = Array.isArray(body?.history) ? body.history : []
  const history: ChatMessage[] = []
  for (const item of rawHistory.slice(-12)) {
    if (!item || typeof item !== 'object') continue
    const rec = item as { role?: unknown; content?: unknown }
    const role = rec.role === 'assistant' ? 'assistant' : rec.role === 'user' ? 'user' : null
    const content = typeof rec.content === 'string' ? rec.content.trim().slice(0, 1500) : ''
    if (role && content) history.push({ role, content })
  }

  try {
    const result = await generateReply({
      config: aiConfig,
      systemPrompt,
      messages: [...history, { role: 'user', content: message }],
      ...(combinedTools ? { tools: combinedTools } : {}),
    })

    void logAiUsage(db, {
      accountId: account.id,
      conversationId: null,
      mode: 'auto_reply',
      provider: aiConfig.provider,
      model: aiConfig.model,
      usage: result.usage,
    })

    const fallback = isCore
      ? 'I can connect you with our team on WhatsApp to help you faster.'
      : 'Posso direcionar você para nossa equipe no WhatsApp para ajudar melhor.'
    return NextResponse.json(
      {
        reply: result.handoff || !result.text ? fallback : result.text,
        handoff: Boolean(result.handoff || !result.text),
        whatsapp_handoff_url: buildHandoffUrl(cfg),
        branding: BRANDING,
      },
      { status: 200, headers: corsHeaders(origin) },
    )
  } catch (err) {
    console.error('[external webchat public] failed:', err)
    const friendly = formatUserFriendlyAiError(err, isCore ? 'en' : 'pt')
    return NextResponse.json(
      { error: friendly.message, code: friendly.code },
      { status: friendly.status, headers: corsHeaders(origin) },
    )
  }
}
