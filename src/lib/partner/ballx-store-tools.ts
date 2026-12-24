export type BallxStoreIntent =
  | 'order_status'
  | 'raffle_tickets'
  | 'raffle_result'
  | 'partners'
  | 'store_contact'

export interface BallxStoreQueryResult {
  intent: BallxStoreIntent
  data: unknown
}

export interface BallxStoreContact {
  vendor_id?: number
  product_id?: number
  order_id?: number
  store_name: string
  store_url?: string | null
  whatsapp: string
  has_whatsapp_pro?: boolean
}

/**
 * Extract an explicit numeric order reference from a customer message
 * (e.g., "pedido #12345", "pedido 12345", "order #987") for dynamic seller handoff.
 */
export function extractOrderId(messageText: string): string | null {
  if (!messageText) return null
  const match = messageText.match(/(?:pedido|order|compra)\s*#?\s*(\d{3,10})\b|#(\d{3,10})\b/i)
  const digits = match?.[1] ?? match?.[2] ?? ''
  return /^\d{3,10}$/.test(digits) ? digits : null
}

/**
 * Normalize phone numbers to digits-only so verified WhatsApp sender identity
 * is passed safely to BALLX's read-only Bot API.
 */
export function normalizeVerifiedPhone(phone: string | null | undefined): string {
  if (!phone) return ''
  return phone.replace(/\D/g, '')
}

/**
 * Detect whether the customer message asks about BALLX Store orders,
 * raffles, partner discounts, or store support contacts (Portuguese & English).
 */
export function detectBallxIntent(messageText: string): BallxStoreIntent | null {
  const text = messageText.toLowerCase().trim()
  if (!text) return null

  if (
    /\b(pedido|pedidos|encomenda|rastreio|entrega|compra|order|tracking|delivery|shipping)\b/.test(
      text,
    )
  ) {
    return 'order_status'
  }

  if (
    /\b(resultado|ganhador|ganhou|sorteio saiu|result|winner|drawn)\b/.test(
      text,
    )
  ) {
    return 'raffle_result'
  }

  if (
    /\b(rifa|rifas|bilhete|bilhetes|cota|cotas|n[uú]mero|sorteio|raffle|ticket|tickets)\b/.test(
      text,
    )
  ) {
    return 'raffle_tickets'
  }

  if (
    /\b(parceiro|parceiros|parceria|desconto|benef[ií]cio|partner|partners|discount)\b/.test(
      text,
    )
  ) {
    return 'partners'
  }

  if (
    /\b(endere[cç]o|hor[aá]rio|contato|loja|telefone|onde fica|address|hours|store contact)\b/.test(
      text,
    )
  ) {
    return 'store_contact'
  }

  return null
}

function endpointForIntent(
  intent: BallxStoreIntent,
  verifiedPhone: string,
): { path: string; requiresPhone: boolean } {
  const q = `phone=${encodeURIComponent(verifiedPhone)}`
  switch (intent) {
    case 'order_status':
      return { path: `/order-status?${q}`, requiresPhone: true }
    case 'raffle_tickets':
      return { path: `/raffle-tickets?${q}`, requiresPhone: true }
    case 'raffle_result':
      return { path: `/raffle-result`, requiresPhone: false }
    case 'partners':
      return { path: `/partners`, requiresPhone: false }
    case 'store_contact':
      return { path: `/store-contact`, requiresPhone: false }
  }
}

/**
 * Fetch verified read-only context from the BALLX Store API (`BALLX_BOT_API_BASE_URL`)
 * using ONLY the authenticated inbound WhatsApp sender phone (`contacts.phone`).
 *
 * Security rules:
 *   1. NEVER extract phone numbers from customer message text.
 *   2. For merchant workspaces (`isInternalBallx !== true`), NEVER fall back to
 *      the global `BALLX_BOT_API_KEY`; require the merchant's scoped `apiKey`!
 */
export async function fetchBallxStoreContext(args: {
  verifiedPhone: string | null | undefined
  messageText: string
  baseUrl?: string
  apiKey?: string
  isInternalBallx?: boolean
  productId?: number | null
  orderId?: string | null
  vendorId?: number | null
}): Promise<string | null> {
  const intent = detectBallxIntent(args.messageText)
  if (!intent) return null

  const baseUrl = (
    args.baseUrl ?? process.env.BALLX_BOT_API_BASE_URL ?? ''
  )
    .trim()
    .replace(/\/+$/, '')

  // Function 1 security lock: only internal_ballx may use the global env key.
  const allowGlobalFallback = args.isInternalBallx !== false
  const explicitKey = (args.apiKey ?? '').trim()
  const apiKey =
    explicitKey ||
    (allowGlobalFallback ? (process.env.BALLX_BOT_API_KEY ?? '').trim() : '')
  if (!baseUrl || !apiKey) return null

  const cleanPhone = normalizeVerifiedPhone(args.verifiedPhone)
  const { path: basePath, requiresPhone } = endpointForIntent(intent, cleanPhone)
  if (requiresPhone && !cleanPhone) {
    return null
  }

  let path = basePath
  if (intent === 'store_contact') {
    const qs = new URLSearchParams()
    if (args.productId && args.productId > 0) qs.set('product_id', String(args.productId))
    if (args.orderId && /^\d+$/.test(args.orderId)) qs.set('order_id', args.orderId)
    if (args.vendorId && args.vendorId > 0) qs.set('vendor_id', String(args.vendorId))
    const extra = qs.toString()
    if (extra) path = `/store-contact?${extra}`
  }

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5_000)
    try {
      const stagingBasicAuth = process.env.BALLX_STAGING_BASIC_AUTH?.trim() ?? ''
      const headers: Record<string, string> = {
        Authorization: stagingBasicAuth
          ? `Basic ${Buffer.from(stagingBasicAuth).toString('base64')}`
          : `Bearer ${apiKey}`,
        'X-Ballx-Bot-Key': apiKey,
        Accept: 'application/json',
      }

      const response = await fetch(`${baseUrl}${path}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      })

      if (!response.ok) return null
      const json = (await response.json().catch(() => null)) as unknown
      if (!json) return null

      const serialized = JSON.stringify(json)
      if (!serialized || serialized.length === 0) return null

      return [
        '### Verified BALLX Store Data (read-only live lookup)',
        `Intent: ${intent}`,
        `Customer Verified Phone: ${cleanPhone || 'N/A'}`,
        `Data: ${serialized.slice(0, 2000)}`,
        'Use ONLY this verified data when answering the customer; do not invent order or raffle details.',
      ].join('\n')
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    console.warn('[ballx-store-tools] lookup failed (continuing):', err)
    return null
  }
}

/**
 * Resolve the responsible Dokan seller contact & WhatsApp number for Function 2
 * dynamic handoff inside Assistente BALLX.
 */
export async function fetchBallxStoreContact(args: {
  baseUrl?: string
  apiKey?: string
  productId?: number | null
  orderId?: string | null
  vendorId?: number | null
}): Promise<BallxStoreContact | null> {
  const baseUrl = (
    args.baseUrl ?? process.env.BALLX_BOT_API_BASE_URL ?? ''
  )
    .trim()
    .replace(/\/+$/, '')
  const apiKey = (args.apiKey ?? process.env.BALLX_BOT_API_KEY ?? '').trim()
  if (!baseUrl || !apiKey) return null

  const qs = new URLSearchParams()
  if (args.productId && args.productId > 0) qs.set('product_id', String(args.productId))
  if (args.orderId && /^\d+$/.test(args.orderId)) qs.set('order_id', args.orderId)
  if (args.vendorId && args.vendorId > 0) qs.set('vendor_id', String(args.vendorId))
  const query = qs.toString()
  if (!query) return null

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5_000)
    try {
      const stagingBasicAuth = process.env.BALLX_STAGING_BASIC_AUTH?.trim() ?? ''
      const headers: Record<string, string> = {
        Authorization: stagingBasicAuth
          ? `Basic ${Buffer.from(stagingBasicAuth).toString('base64')}`
          : `Bearer ${apiKey}`,
        'X-Ballx-Bot-Key': apiKey,
        Accept: 'application/json',
      }
      const res = await fetch(`${baseUrl}/store-contact?${query}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      })
      if (!res.ok) return null
      const json = (await res.json().catch(() => null)) as Partial<BallxStoreContact> | null
      if (!json || typeof json.store_name !== 'string') return null
      return {
        vendor_id: typeof json.vendor_id === 'number' ? json.vendor_id : undefined,
        product_id: typeof json.product_id === 'number' ? json.product_id : undefined,
        order_id: typeof json.order_id === 'number' ? json.order_id : undefined,
        store_name: json.store_name,
        store_url: typeof json.store_url === 'string' ? json.store_url : null,
        whatsapp: normalizeVerifiedPhone(json.whatsapp),
        has_whatsapp_pro: Boolean(json.has_whatsapp_pro),
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    console.warn('[ballx-store-tools] store-contact failed:', err)
    return null
  }
}
