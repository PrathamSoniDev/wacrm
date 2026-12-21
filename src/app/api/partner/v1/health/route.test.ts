import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const supabaseAdminMock = vi.fn()
vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => supabaseAdminMock(),
}))

import { GET } from './route'

function makeDbMock(options: {
  probeError?: { message: string } | null
  assistantRow?: { id: string } | null
}) {
  return {
    from: () => {
      const filters: Array<[string, string]> = []
      const chain = {
        select: () => chain,
        eq: (col: string, val: string) => {
          filters.push([col, val])
          return chain
        },
        limit: () => {
          const isAssistantQuery = filters.some(
            ([col]) => col === 'external_merchant_id',
          )
          if (isAssistantQuery) {
            return {
              maybeSingle: async () => ({
                data: options.assistantRow ?? null,
                error: options.probeError ?? null,
              }),
            }
          }
          return Promise.resolve({
            data: options.probeError ? null : [],
            error: options.probeError ?? null,
          })
        },
      }
      return chain
    },
  }
}

describe('GET /api/partner/v1/health', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.BALLX_PARTNER_API_KEY = 'partner-secret-test'
    process.env.PLATFORM_GEMINI_API_KEY = 'gemini-test-key'
    supabaseAdminMock.mockReset()
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('returns 503 when BALLX_PARTNER_API_KEY is not configured', async () => {
    delete process.env.BALLX_PARTNER_API_KEY
    const req = new Request('https://watbot.test/api/partner/v1/health')
    const res = await GET(req)
    expect(res.status).toBe(503)
  })

  it('returns 401 when partner key is missing or invalid', async () => {
    const req = new Request('https://watbot.test/api/partner/v1/health', {
      headers: { 'X-Partner-Api-Key': 'wrong-key' },
    })
    const res = await GET(req)
    expect(res.status).toBe(401)
  })

  it('returns 200 with full diagnostics when assistant is provisioned', async () => {
    supabaseAdminMock.mockReturnValue(
      makeDbMock({ assistantRow: { id: 'acct-internal-1' } }),
    )
    const req = new Request(
      'https://watbot.test/api/partner/v1/health?merchant_id=ballx-store-main',
      { headers: { 'X-Partner-Api-Key': 'partner-secret-test' } },
    )
    const res = await GET(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json).toMatchObject({
      ok: true,
      service: 'watbot-partner-api',
      version: '2.0.0',
      partner: 'ballx',
      gemini_configured: true,
      db_ready: true,
      assistant_provisioned: true,
    })
    expect(typeof json.timestamp).toBe('string')
  })

  it('reports db_ready=false cleanly when database query fails', async () => {
    delete process.env.PLATFORM_GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    supabaseAdminMock.mockReturnValue(
      makeDbMock({ probeError: { message: 'column does not exist' } }),
    )
    const req = new Request('https://watbot.test/api/partner/v1/health', {
      headers: { Authorization: 'Bearer partner-secret-test' },
    })
    const res = await GET(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.gemini_configured).toBe(false)
    expect(json.db_ready).toBe(false)
    expect(json.assistant_provisioned).toBe(false)
  })
})
