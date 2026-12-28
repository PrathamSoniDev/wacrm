import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { getSiteUrl } from '@/lib/brand'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { isBusinessCatalogPlan } from '@/lib/partner/ballx-catalog-api'
import {
  EXTERNAL_WOO_CONNECTOR_ENABLED,
  normalizeSafeWooUrl,
  testExternalWooConnection,
} from '@/lib/partner/external-woo-tools'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'

type Params = { params: Promise<{ id: string }> }

function normalizeDomain(raw: string): string | null {
  const s = raw.trim().toLowerCase()
  if (!s) return null
  if (s.startsWith('*.')) {
    const rest = s.slice(2).replace(/\/.*$/, '')
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(rest) ? `*.${rest}` : null
  }
  try {
    const withProto = s.includes('://') ? s : `https://${s}`
    const u = new URL(withProto)
    return u.hostname.toLowerCase()
  } catch {
    const clean = s.replace(/\/.*$/, '').replace(/:\d+$/, '')
    return /^[a-z0-9.-]+$/.test(clean) ? clean : null
  }
}

function buildEmbedSnippet(widgetKey: string): string {
  const base = getSiteUrl().replace(/\/+$/, '')
  return `<script async src="${base}/embed/watbot-widget.js" data-key="${widgetKey}"></script>`
}

function formatWidgetResponse(
  account: { partner_plan: string | null; partner_config: Record<string, unknown> },
) {
  const cfg = account.partner_config ?? {}
  const eligible = isBusinessCatalogPlan(account.partner_plan)
  const widgetKey = typeof cfg.external_widget_key === 'string' ? cfg.external_widget_key : ''
  const domains = Array.isArray(cfg.external_widget_domains)
    ? cfg.external_widget_domains.filter((d): d is string => typeof d === 'string')
    : []

  return {
    plan: account.partner_plan ?? 'founders',
    eligible,
    enabled: Boolean(cfg.external_widget_enabled),
    widget_key: widgetKey || null,
    embed_snippet: widgetKey ? buildEmbedSnippet(widgetKey) : null,
    domains,
    title: typeof cfg.external_widget_title === 'string' ? cfg.external_widget_title : 'Atendimento Online',
    subtitle: typeof cfg.external_widget_subtitle === 'string' ? cfg.external_widget_subtitle : 'Respostas rápidas em tempo real',
    greeting: typeof cfg.external_widget_greeting === 'string' ? cfg.external_widget_greeting : 'Olá! Como posso ajudar você hoje?',
    accent_color: typeof cfg.external_widget_accent === 'string' ? cfg.external_widget_accent : '#00C875',
    position: cfg.external_widget_position === 'left' ? 'left' : 'right',
    external_wc_enabled: EXTERNAL_WOO_CONNECTOR_ENABLED,
    external_wc_url: EXTERNAL_WOO_CONNECTOR_ENABLED && typeof cfg.external_wc_url === 'string' ? cfg.external_wc_url : '',
    external_wc_configured: EXTERNAL_WOO_CONNECTOR_ENABLED && Boolean(cfg.external_wc_url && cfg.external_wc_ck_enc && cfg.external_wc_cs_enc),
  }
}

/**
 * GET /api/partner/v1/merchants/[id]/external-widget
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

  return NextResponse.json(formatWidgetResponse(account))
}

/**
 * PATCH /api/partner/v1/merchants/[id]/external-widget
 * Function 3 (Business Plan only): saves external chat widget settings, domain
 * allowlist, and optional AES-256-GCM encrypted external WooCommerce credentials.
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  if (!isBusinessCatalogPlan(account.partner_plan)) {
    return NextResponse.json(
      {
        error: 'O chat para site externo está disponível apenas no plano Business.',
        code: 'plan_upgrade_required',
      },
      { status: 403 },
    )
  }

  const currentCfg = { ...(account.partner_config ?? {}) }
  if (typeof currentCfg.external_widget_key !== 'string' || !currentCfg.external_widget_key) {
    currentCfg.external_widget_key = `bxw_pub_${randomBytes(16).toString('hex')}`
  }

  if (typeof body.enabled === 'boolean') {
    currentCfg.external_widget_enabled = body.enabled
  }

  if (Array.isArray(body.domains)) {
    const clean = Array.from(
      new Set(
        body.domains
          .filter((d): d is string => typeof d === 'string')
          .map(normalizeDomain)
          .filter((d): d is string => d !== null),
      ),
    ).slice(0, 20)
    currentCfg.external_widget_domains = clean
  }

  if (typeof body.title === 'string') {
    currentCfg.external_widget_title = body.title.trim().slice(0, 60) || 'Atendimento Online'
  }
  if (typeof body.subtitle === 'string') {
    currentCfg.external_widget_subtitle = body.subtitle.trim().slice(0, 100)
  }
  if (typeof body.greeting === 'string') {
    currentCfg.external_widget_greeting = body.greeting.trim().slice(0, 400)
  }
  if (typeof body.accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accent_color.trim())) {
    currentCfg.external_widget_accent = body.accent_color.trim()
  }
  if (body.position === 'left' || body.position === 'right') {
    currentCfg.external_widget_position = body.position
  }

  if (EXTERNAL_WOO_CONNECTOR_ENABLED) {
    if (typeof body.external_wc_url === 'string') {
      const trimmed = body.external_wc_url.trim()
      if (!trimmed) {
        currentCfg.external_wc_url = ''
        delete currentCfg.external_wc_ck_enc
        delete currentCfg.external_wc_cs_enc
      } else {
        const safe = normalizeSafeWooUrl(trimmed)
        if (!safe) {
          return NextResponse.json(
            { error: 'URL da loja WooCommerce inválida. Use HTTPS público.' },
            { status: 400 },
          )
        }
        currentCfg.external_wc_url = safe
      }
    }

    if (typeof body.external_wc_ck === 'string') {
      const ck = body.external_wc_ck.trim()
      if (ck && !ck.includes('***')) {
        currentCfg.external_wc_ck_enc = encrypt(ck)
      }
    }
    if (typeof body.external_wc_cs === 'string') {
      const cs = body.external_wc_cs.trim()
      if (cs && !cs.includes('***')) {
        currentCfg.external_wc_cs_enc = encrypt(cs)
      }
    }
  }

  const { error } = await db
    .from('accounts')
    .update({ partner_config: currentCfg, updated_at: new Date().toISOString() })
    .eq('id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to save external widget config.' }, { status: 500 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.widget.updated',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: `/api/partner/v1/merchants/${id}/external-widget`,
    statusCode: 200,
    summary: `Updated external widget settings (${currentCfg.external_widget_enabled ? 'enabled' : 'disabled'})`,
    metadata: {
      enabled: Boolean(currentCfg.external_widget_enabled),
      domains_count: Array.isArray(currentCfg.external_widget_domains)
        ? currentCfg.external_widget_domains.length
        : 0,
    },
  })

  return NextResponse.json(
    formatWidgetResponse({ partner_plan: account.partner_plan, partner_config: currentCfg }),
  )
}

/**
 * POST /api/partner/v1/merchants/[id]/external-widget
 * Actions: `rotate_key` | `test_woo`
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const action = typeof body?.action === 'string' ? body.action.trim().toLowerCase() : ''

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  if (!isBusinessCatalogPlan(account.partner_plan)) {
    return NextResponse.json(
      { error: 'Disponível apenas no plano Business.', code: 'plan_upgrade_required' },
      { status: 403 },
    )
  }

  const currentCfg = { ...(account.partner_config ?? {}) }

  if (action === 'rotate_key') {
    currentCfg.external_widget_key = `bxw_pub_${randomBytes(16).toString('hex')}`
    const { error } = await db
      .from('accounts')
      .update({ partner_config: currentCfg, updated_at: new Date().toISOString() })
      .eq('id', account.id)
    if (error) {
      return NextResponse.json({ error: 'Failed to rotate widget key.' }, { status: 500 })
    }
    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.widget.key_rotated',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'POST',
      path: `/api/partner/v1/merchants/${id}/external-widget`,
      statusCode: 200,
      summary: 'Rotated external chat widget public key',
    })
    return NextResponse.json(
      formatWidgetResponse({ partner_plan: account.partner_plan, partner_config: currentCfg }),
    )
  }

  if (action === 'test_woo') {
    if (!EXTERNAL_WOO_CONNECTOR_ENABLED) {
      return NextResponse.json(
        {
          ok: false,
          code: 'external_woo_disabled',
          error:
            'Conector WooCommerce externo desativado nesta versão. Todo o carrinho e checkout acontecem na BALLX.',
        },
        { status: 403 },
      )
    }
    const url =
      typeof body?.external_wc_url === 'string' && body.external_wc_url.trim()
        ? body.external_wc_url.trim()
        : String(currentCfg.external_wc_url ?? '')
    let ck = typeof body?.external_wc_ck === 'string' ? body.external_wc_ck.trim() : ''
    let cs = typeof body?.external_wc_cs === 'string' ? body.external_wc_cs.trim() : ''

    try {
      if ((!ck || ck.includes('***')) && typeof currentCfg.external_wc_ck_enc === 'string') {
        ck = decrypt(currentCfg.external_wc_ck_enc)
      }
      if ((!cs || cs.includes('***')) && typeof currentCfg.external_wc_cs_enc === 'string') {
        cs = decrypt(currentCfg.external_wc_cs_enc)
      }
    } catch {
      return NextResponse.json({ ok: false, error: 'Chaves salvas não puderam ser lidas.' }, { status: 400 })
    }

    const result = await testExternalWooConnection(url, ck, cs)
    return NextResponse.json(result, { status: result.ok ? 200 : 400 })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
