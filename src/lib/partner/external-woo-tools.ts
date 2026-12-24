import type { GeminiFunctionDeclaration } from '@/lib/ai/types'
import { decrypt } from '@/lib/whatsapp/encryption'

/**
 * Centralized feature flag (Thiago decision, Dec 24, 2026):
 * External WooCommerce connector is kept OFF in v7.0.0 so all cart & checkout
 * stays strictly on BALLX. Flip to `true` when ready to re-enable.
 */
export const EXTERNAL_WOO_CONNECTOR_ENABLED = false

export interface ExternalWooConfig {
  baseUrl: string
  consumerKey: string
  consumerSecret: string
}

const PRIVATE_IP_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|169\.254\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i

/**
 * Validates an external WooCommerce store URL to prevent SSRF against
 * loopback or RFC1918 private network addresses.
 */
export function normalizeSafeWooUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    const isProd = process.env.NODE_ENV === 'production'
    if (parsed.protocol !== 'https:' && (isProd || parsed.protocol !== 'http:')) {
      return null
    }
    if (PRIVATE_IP_RE.test(parsed.hostname) && isProd) {
      return null
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname) && isProd) {
      // Disallow direct raw IPv4 hosts in production
      return null
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '')
  } catch {
    return null
  }
}

export function resolveExternalWooConfig(
  partnerCfg?: Record<string, unknown> | null,
): ExternalWooConfig | null {
  if (!EXTERNAL_WOO_CONNECTOR_ENABLED) return null
  if (!partnerCfg) return null
  const rawUrl =
    typeof partnerCfg.external_wc_url === 'string' ? partnerCfg.external_wc_url : ''
  const ckEnc =
    typeof partnerCfg.external_wc_ck_enc === 'string'
      ? partnerCfg.external_wc_ck_enc
      : ''
  const csEnc =
    typeof partnerCfg.external_wc_cs_enc === 'string'
      ? partnerCfg.external_wc_cs_enc
      : ''

  const baseUrl = normalizeSafeWooUrl(rawUrl)
  if (!baseUrl || !ckEnc || !csEnc) return null

  try {
    const consumerKey = decrypt(ckEnc).trim()
    const consumerSecret = decrypt(csEnc).trim()
    if (!consumerKey || !consumerSecret) return null
    return { baseUrl, consumerKey, consumerSecret }
  } catch {
    return null
  }
}

async function wooGet<T = unknown>(
  cfg: ExternalWooConfig,
  pathWithQuery: string,
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6_000)
  try {
    const auth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64')
    const res = await fetch(`${cfg.baseUrl}${pathWithQuery}`, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    })

    const json = (await res.json().catch(() => null)) as T | { message?: string } | null
    if (!res.ok) {
      const msg =
        json && typeof json === 'object' && 'message' in json && typeof json.message === 'string'
          ? json.message
          : `HTTP ${res.status}`
      return { ok: false, status: res.status, error: msg }
    }
    return { ok: true, data: (json ?? []) as T }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'External WooCommerce request failed',
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function testExternalWooConnection(
  rawUrl: string,
  consumerKey: string,
  consumerSecret: string,
): Promise<{ ok: boolean; error?: string; sample_count?: number }> {
  const baseUrl = normalizeSafeWooUrl(rawUrl)
  if (!baseUrl) {
    return { ok: false, error: 'URL inválida. Use HTTPS público (ex.: https://sualoja.com.br).' }
  }
  const ck = consumerKey.trim()
  const cs = consumerSecret.trim()
  if (!ck || !cs) {
    return { ok: false, error: 'Informe Consumer Key e Consumer Secret (somente leitura).' }
  }
  const res = await wooGet<unknown[]>(
    { baseUrl, consumerKey: ck, consumerSecret: cs },
    '/wp-json/wc/v3/products?per_page=1&status=publish',
  )
  if (!res.ok) {
    return { ok: false, error: res.error }
  }
  return { ok: true, sample_count: Array.isArray(res.data) ? res.data.length : 0 }
}

export const EXTERNAL_WOO_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'external_woo_search_products',
    description:
      'Busca produtos na loja WooCommerce externa própria do lojista (nome, preço, estoque e link).',
    parameters: {
      type: 'OBJECT',
      properties: {
        busca: {
          type: 'STRING',
          description: 'Nome ou palavra-chave do produto.',
        },
      },
      required: ['busca'],
    },
  },
  {
    name: 'external_woo_check_order',
    description:
      'Consulta o status de um pedido na loja WooCommerce externa somente após o cliente informar o número do pedido E o e-mail ou telefone usado na compra.',
    parameters: {
      type: 'OBJECT',
      properties: {
        order_id: {
          type: 'INTEGER',
          description: 'Número do pedido.',
        },
        verification: {
          type: 'STRING',
          description: 'E-mail ou telefone completo informado pelo cliente para confirmar a compra.',
        },
      },
      required: ['order_id', 'verification'],
    },
  },
]

export async function executeExternalWooTool(
  name: string,
  args: Record<string, unknown>,
  cfg: ExternalWooConfig,
): Promise<Record<string, unknown>> {
  if (name === 'external_woo_search_products') {
    const busca = typeof args.busca === 'string' ? args.busca.trim() : ''
    if (!busca) return { ok: false, error: 'missing_busca' }

    const res = await wooGet<Array<Record<string, unknown>>>(
      cfg,
      `/wp-json/wc/v3/products?search=${encodeURIComponent(busca)}&status=publish&per_page=8`,
    )
    if (!res.ok) return { ok: false, error: res.error }
    const items = (Array.isArray(res.data) ? res.data : []).map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      stock_status: p.stock_status,
      permalink: p.permalink,
    }))
    return { ok: true, produtos: items }
  }

  if (name === 'external_woo_check_order') {
    const orderId = Math.floor(Number(args.order_id))
    const verification = typeof args.verification === 'string' ? args.verification.trim() : ''
    if (!Number.isFinite(orderId) || orderId <= 0 || !verification) {
      return { ok: false, error: 'missing_order_or_verification' }
    }

    const res = await wooGet<Record<string, unknown>>(
      cfg,
      `/wp-json/wc/v3/orders/${orderId}`,
    )
    if (!res.ok) return { ok: false, error: 'pedido_nao_encontrado' }

    const billing =
      res.data.billing && typeof res.data.billing === 'object'
        ? (res.data.billing as Record<string, unknown>)
        : {}
    const orderEmail = String(billing.email ?? '').trim().toLowerCase()
    const orderPhone = String(billing.phone ?? '').replace(/\D/g, '')
    const verEmail = verification.toLowerCase()
    const verPhone = verification.replace(/\D/g, '')

    const emailMatch = orderEmail !== '' && verEmail === orderEmail
    const phoneMatch =
      orderPhone.length >= 8 &&
      verPhone.length >= 8 &&
      orderPhone.slice(-8) === verPhone.slice(-8)

    if (!emailMatch && !phoneMatch) {
      return {
        ok: false,
        error: 'verificacao_nao_confere',
        message: 'Os dados informados não correspondem ao pedido.',
      }
    }

    return {
      ok: true,
      order_id: res.data.id,
      status: res.data.status,
      total: res.data.total,
      currency: res.data.currency,
      date_created: res.data.date_created,
    }
  }

  return { ok: false, error: 'unknown_tool' }
}

export function buildExternalWooSystemInstruction(): string {
  return [
    '### Loja Externa WooCommerce (Somente Leitura)',
    '- Você também pode buscar produtos (`external_woo_search_products`) e consultar pedidos (`external_woo_check_order`) na loja externa do lojista.',
    '- Para consultar pedidos, SEMPRE peça o número do pedido e o e-mail ou telefone da compra para validar a identidade.',
  ].join('\n')
}
