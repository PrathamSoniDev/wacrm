import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { verifySignatureHeader } from '@/lib/webhooks/sign'
import { emitPartnerWebhook } from './webhooks'

describe('partner webhook delivery', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.BALLX_WEBHOOK_URL = 'https://ballx.store/wp-json/watbot/v1/hooks'
    process.env.BALLX_WEBHOOK_SECRET = 'whsec_test_123456'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.unstubAllGlobals()
  })

  it('delivers signed HMAC-SHA256 webhooks and records delivery log', async () => {
    let capturedHeaders: Record<string, string> = {}
    let capturedBody = ''
    const inserted: Record<string, unknown>[] = []

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>
        capturedBody = String(init?.body ?? '')
        return Promise.resolve(new Response('ok', { status: 200 }))
      }),
    )

    const db = {
      from: () => ({
        insert: (row: Record<string, unknown>) => {
          inserted.push(row)
          return Promise.resolve({ error: null })
        },
      }),
    } as unknown as SupabaseClient

    const result = await emitPartnerWebhook(db, {
      partnerSource: 'ballx',
      accountId: 'acct-1',
      eventType: 'usage.threshold_90',
      data: { used: 900, limit: 1000 },
    })

    expect(result.delivered).toBe(true)
    expect(capturedHeaders['X-WatBot-Event']).toBe('usage.threshold_90')
    expect(
      verifySignatureHeader(
        capturedHeaders['X-WatBot-Signature'],
        capturedBody,
        'whsec_test_123456',
        Math.floor(Date.now() / 1000),
      ),
    ).toBe(true)
    expect(inserted).toHaveLength(1)
    expect(inserted[0].success).toBe(true)
  })

  it('skips cleanly when BALLX_WEBHOOK_URL is unset', async () => {
    delete process.env.BALLX_WEBHOOK_URL
    const db = { from: vi.fn() } as unknown as SupabaseClient
    const res = await emitPartnerWebhook(db, {
      partnerSource: 'ballx',
      accountId: 'acct-1',
      eventType: 'lead.created',
      data: {},
    })
    expect(res.skipped).toBe(true)
    expect(res.delivered).toBe(false)
  })

  it('attaches Basic Auth alongside X-WatBot-Signature when BALLX_STAGING_BASIC_AUTH is set', async () => {
    process.env.BALLX_STAGING_BASIC_AUTH = 'stage_user:stage_pass'
    let capturedHeaders: Record<string, string> = {}

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>
        return Promise.resolve(new Response('ok', { status: 200 }))
      }),
    )

    const db = {
      from: () => ({
        insert: () => Promise.resolve({ error: null }),
      }),
    } as unknown as SupabaseClient

    const result = await emitPartnerWebhook(db, {
      partnerSource: 'ballx',
      accountId: 'acct-1',
      eventType: 'merchant.whatsapp_connected',
      data: { external_merchant_id: 'wp-12' },
    })

    expect(result.delivered).toBe(true)
    expect(capturedHeaders.Authorization).toBe(
      `Basic ${Buffer.from('stage_user:stage_pass').toString('base64')}`,
    )
    expect(capturedHeaders['X-WatBot-Signature']).toBeTruthy()
  })
})
