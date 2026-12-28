import { describe, expect, it, vi } from 'vitest'

const mockRows = [
  {
    id: 'log-1',
    admin_user_id: null,
    admin_email: 'partner:ballx',
    action: 'partner.whatsapp.updated',
    target_type: 'partner_merchant',
    target_id: 'wp-87',
    metadata: {
      partner_source: 'ballx',
      external_merchant_id: 'wp-87',
      method: 'POST',
      path: '/api/partner/v1/merchants/wp-87/whatsapp',
      status_code: 200,
      summary: 'Updated WhatsApp connection',
    },
    created_at: new Date().toISOString(),
  },
  {
    id: 'log-2',
    admin_user_id: null,
    admin_email: 'partner:ballx',
    action: 'partner.ai.draft_generated',
    target_type: 'partner_merchant',
    target_id: 'wp-2',
    metadata: {
      partner_source: 'ballx',
      external_merchant_id: 'wp-2',
      method: 'POST',
      path: '/api/partner/v1/merchants/wp-2/conversations/c1/draft',
      status_code: 200,
      summary: 'Generated AI reply draft',
    },
    created_at: new Date().toISOString(),
  },
]

vi.mock('@/lib/admin/auth', () => ({
  requirePlatformAdmin: async () => ({
    admin: {
      from: () => {
        const chain = {
          select: () => chain,
          like: () => chain,
          gte: () => chain,
          order: () => chain,
          limit: async () => ({ data: mockRows, error: null }),
        }
        return chain
      },
    },
  }),
}))

const { GET } = await import('./route')

describe('GET /api/admin/ballx/audit-logs', () => {
  it('returns filtered partner audit logs and facets', async () => {
    const res = await GET(
      new Request('https://app.test/api/admin/ballx/audit-logs?range=30&action=partner.whatsapp'),
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.total).toBe(1)
    expect(body.logs[0].action).toBe('partner.whatsapp.updated')
    expect(body.availableActions).toEqual([
      'partner.ai.draft_generated',
      'partner.whatsapp.updated',
    ])
    expect(body.availableMerchants).toEqual(['wp-2', 'wp-87'])
  })

  it('filters by merchant and search term and supports CSV export', async () => {
    const jsonRes = await GET(
      new Request('https://app.test/api/admin/ballx/audit-logs?merchant=wp-2&search=draft'),
    )
    const jsonBody = await jsonRes.json()
    expect(jsonBody.total).toBe(1)
    expect(jsonBody.logs[0].id).toBe('log-2')

    const csvRes = await GET(
      new Request('https://app.test/api/admin/ballx/audit-logs?format=csv'),
    )
    expect(csvRes.status).toBe(200)
    expect(csvRes.headers.get('content-type')).toContain('text/csv')
    const csvText = await csvRes.text()
    expect(csvText).toContain('partner.whatsapp.updated')
    expect(csvText).toContain('partner.ai.draft_generated')
  })
})
