import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildSignatureHeader } from '@/lib/webhooks/sign'

export type PartnerWebhookEvent =
  | 'usage.threshold_90'
  | 'usage.exhausted'
  | 'merchant.whatsapp_connected'
  | 'merchant.whatsapp_disconnected'
  | 'lead.created'
  | 'service.incident'

export interface EmitPartnerWebhookArgs {
  partnerSource: string
  accountId: string | null
  eventType: PartnerWebhookEvent
  data: Record<string, unknown>
}

export interface EmitPartnerWebhookResult {
  delivered: boolean
  skipped?: boolean
  deliveryId: string
  statusCode?: number | null
  error?: string | null
}

/**
 * Resolve webhook target URL + HMAC secret for a partner integration.
 * Keeps env lookup centralized so tests and multi-partner extensions
 * have a single place to configure.
 */
function resolvePartnerWebhookTarget(partnerSource: string): {
  url: string | null
  secret: string | null
} {
  if (partnerSource === 'ballx') {
    return {
      url: process.env.BALLX_WEBHOOK_URL?.trim() || null,
      secret: process.env.BALLX_WEBHOOK_SECRET?.trim() || null,
    }
  }
  return { url: null, secret: null }
}

/**
 * Deliver a signed webhook event (`WatBot -> Partner`) and persist a
 * delivery log row in `partner_webhook_deliveries`.
 *
 * Uses the exact same Stripe-style HMAC-SHA256 format (`t=<unix>,v1=<hex>`)
 * from `@/lib/webhooks/sign` on `X-WatBot-Signature`.
 * Never throws so caller paths (webhook `after()`, auto-reply, Embedded
 * Signup completion) are never crashed by partner endpoint outages.
 */
export async function emitPartnerWebhook(
  db: SupabaseClient,
  args: EmitPartnerWebhookArgs,
): Promise<EmitPartnerWebhookResult> {
  const deliveryId = `wh_${randomUUID()}`
  const { url, secret } = resolvePartnerWebhookTarget(args.partnerSource)

  if (!url) {
    return { delivered: false, skipped: true, deliveryId }
  }

  const timestampSeconds = Math.floor(Date.now() / 1000)
  const payload = {
    delivery_id: deliveryId,
    event: args.eventType,
    partner: args.partnerSource,
    account_id: args.accountId,
    timestamp: new Date(timestampSeconds * 1000).toISOString(),
    data: args.data,
  }
  const rawBody = JSON.stringify(payload)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-WatBot-Event': args.eventType,
    'X-WatBot-Delivery-Id': deliveryId,
  }
  const stagingBasicAuth =
    args.partnerSource === 'ballx'
      ? (process.env.BALLX_STAGING_BASIC_AUTH?.trim() ?? '')
      : ''
  if (stagingBasicAuth) {
    headers['Authorization'] =
      `Basic ${Buffer.from(stagingBasicAuth).toString('base64')}`
  }
  if (secret) {
    headers['X-WatBot-Signature'] = buildSignatureHeader(
      rawBody,
      secret,
      timestampSeconds,
    )
  }

  let statusCode: number | null = null
  let success = false
  let errorMessage: string | null = null

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: rawBody,
        signal: controller.signal,
      })
      statusCode = response.status
      success = response.ok
      if (!response.ok) {
        const snippet = await response.text().catch(() => '')
        errorMessage = `HTTP ${response.status}${snippet ? `: ${snippet.slice(0, 200)}` : ''}`
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err)
  }

  try {
    await db.from('partner_webhook_deliveries').insert({
      delivery_id: deliveryId,
      partner_source: args.partnerSource,
      account_id: args.accountId,
      event_type: args.eventType,
      target_url: url,
      payload,
      status_code: statusCode,
      success,
      error_message: errorMessage,
    })
  } catch (logErr) {
    console.warn('[partner webhook] failed to log delivery:', logErr)
  }

  return {
    delivered: success,
    deliveryId,
    statusCode,
    error: errorMessage,
  }
}
