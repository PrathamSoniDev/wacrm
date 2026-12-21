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
 * Security rule: NEVER extract phone numbers from customer message text,
 * preventing prompt-injection queries against other customers' data.
 */
export async function fetchBallxStoreContext(args: {
  verifiedPhone: string | null | undefined
  messageText: string
  baseUrl?: string
  apiKey?: string
}): Promise<string | null> {
  const intent = detectBallxIntent(args.messageText)
  if (!intent) return null

  const baseUrl = (
    args.baseUrl ?? process.env.BALLX_BOT_API_BASE_URL ?? ''
  )
    .trim()
    .replace(/\/+$/, '')
  const apiKey = (args.apiKey ?? process.env.BALLX_BOT_API_KEY ?? '').trim()
  if (!baseUrl || !apiKey) return null

  const cleanPhone = normalizeVerifiedPhone(args.verifiedPhone)
  const { path, requiresPhone } = endpointForIntent(intent, cleanPhone)
  if (requiresPhone && !cleanPhone) {
    return null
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
