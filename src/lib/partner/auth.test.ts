import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  authenticatePartnerRequest,
  executePartnerIdempotent,
  hashPartnerToken,
} from './auth'

describe('partner auth & idempotency', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.BALLX_PARTNER_API_KEY = 'ballx-secret-key-123'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('accepts matching X-Partner-Api-Key or Bearer token', () => {
    const req1 = new Request('https://watbot.test/api/partner/v1/merchants', {
      headers: { 'X-Partner-Api-Key': 'ballx-secret-key-123' },
    })
    expect(authenticatePartnerRequest(req1)).toEqual({
      ok: true,
      partnerSource: 'ballx',
    })

    const req2 = new Request('https://watbot.test/api/partner/v1/merchants', {
      headers: { Authorization: 'Bearer ballx-secret-key-123' },
    })
    expect(authenticatePartnerRequest(req2)).toEqual({
      ok: true,
      partnerSource: 'ballx',
    })
  })

  it('rejects missing or invalid partner API keys with 401', () => {
    const req = new Request('https://watbot.test/api/partner/v1/merchants', {
      headers: { 'X-Partner-Api-Key': 'wrong-key' },
    })
    const res = authenticatePartnerRequest(req)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.response.status).toBe(401)
    }
  })

  it('hashes partner tokens deterministically with SHA-256', () => {
    expect(hashPartnerToken('abc')).toBe(hashPartnerToken('abc'))
    expect(hashPartnerToken('abc')).not.toBe(hashPartnerToken('abcd'))
    expect(hashPartnerToken('abc')).toHaveLength(64)
  })

  it('replays stored response on duplicate Idempotency-Key', async () => {
    let calls = 0
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: {
                      status_code: 201,
                      response_body: { created: true, id: 'cached' },
                    },
                  }),
              }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient

    const res = await executePartnerIdempotent(
      db,
      {
        partnerSource: 'ballx',
        idempotencyKey: 'idem-1',
        endpoint: 'POST /api/partner/v1/merchants',
      },
      async () => {
        calls++
        return { status: 201, body: { created: true, id: 'fresh' } }
      },
    )

    expect(calls).toBe(0)
    expect(res.status).toBe(201)
    expect(res.headers.get('X-Idempotent-Replay')).toBe('true')
    expect(await res.json()).toEqual({ created: true, id: 'cached' })
  })
})
