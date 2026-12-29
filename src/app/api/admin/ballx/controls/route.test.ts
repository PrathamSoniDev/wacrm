import { describe, expect, it, vi } from 'vitest'

const accountUpdateCalls: Record<string, unknown>[] = []
const aiConfigUpdateCalls: Record<string, unknown>[] = []
const adminLogCalls: Record<string, unknown>[] = []

vi.mock('@/lib/admin/auth', () => ({
  logAdminAction: async (input: Record<string, unknown>) => {
    adminLogCalls.push(input)
  },
  requirePlatformAdmin: async () => ({
    userId: 'admin-1',
    email: 'admin@watbot.test',
    role: 'super_admin',
    admin: {
      from: (table: string) => {
        if (table === 'accounts') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 'acct-ballx',
                      name: 'Assistente BALLX',
                      external_merchant_id: 'ballx-store-main',
                      partner_config: {},
                    },
                    error: null,
                  }),
                }),
                order: async () => ({
                  data: [
                    {
                      id: 'acct-ballx',
                      name: 'Assistente BALLX',
                      external_merchant_id: 'ballx-store-main',
                      partner_plan: 'internal_ballx',
                      partner_status: 'active',
                      partner_config: {
                        ai_thinking_level: 'low',
                        ai_semantic_search_enabled: true,
                        ai_faq_first_handoff: true,
                        ai_auto_reply_max_override: 0,
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            }),
            update: (patch: Record<string, unknown>) => {
              accountUpdateCalls.push(patch)
              return { eq: async () => ({ error: null }) }
            },
          }
        }
        if (table === 'ai_configs') {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    account_id: 'acct-ballx',
                    provider: 'gemini',
                    model: 'gemini-4-hydrogen',
                    is_active: true,
                    auto_reply_enabled: true,
                    auto_reply_max_per_conversation: 20,
                  },
                ],
              }),
            }),
            update: (patch: Record<string, unknown>) => {
              aiConfigUpdateCalls.push(patch)
              return { eq: async () => ({ error: null }) }
            },
          }
        }
        // head counts
        const countChain = {
          select: () => countChain,
          eq: () => countChain,
          not: async () => ({ count: 81 }),
          then: (resolve: (v: { count: number }) => void) =>
            resolve({ count: 81 }),
        }
        return countChain
      },
    },
  }),
}))

const { GET, PATCH } = await import('./route')

describe('/api/admin/ballx/controls', () => {
  it('returns workspaces with effective override and KB stats', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.workspaces).toHaveLength(1)
    expect(body.workspaces[0]).toMatchObject({
      externalMerchantId: 'ballx-store-main',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
      semanticSearchEnabled: true,
      faqFirstHandoff: true,
      autoReplyMaxPerConversation: 0,
    })
  })

  it('updates model, thinking level, switches, and unlimited cap with audit log', async () => {
    accountUpdateCalls.length = 0
    aiConfigUpdateCalls.length = 0
    adminLogCalls.length = 0

    const res = await PATCH(
      new Request('https://app.test/api/admin/ballx/controls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'acct-ballx',
          model: 'gemini-4-hydrogen',
          thinkingLevel: 'low',
          autoReplyMaxPerConversation: 0,
          semanticSearchEnabled: true,
          faqFirstHandoff: true,
          partnerToolsEnabled: true,
          raffleToolsEnabled: true,
        }),
      }),
    )

    expect(res.status).toBe(200)
    expect(aiConfigUpdateCalls[0]).toMatchObject({
      model: 'gemini-4-hydrogen',
      auto_reply_max_per_conversation: 20,
    })
    expect((accountUpdateCalls[0].partner_config as Record<string, unknown>)).toMatchObject({
      ai_thinking_level: 'low',
      ai_auto_reply_max_override: 0,
      ai_semantic_search_enabled: true,
      ai_faq_first_handoff: true,
      ballx_partner_tools_enabled: true,
      ballx_raffle_tools_enabled: true,
    })
    expect(adminLogCalls[0]).toMatchObject({
      action: 'admin.partner_controls.updated',
    })
  })
})
