import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  resolveAccountMock,
  loadAiConfigMock,
  retrieveKnowledgeMock,
  generateReplyMock,
  logAiUsageMock,
  fetchBallxStoreContextMock,
  emitPartnerWebhookMock,
  rpcMock,
  fakeDb,
} = vi.hoisted(() => {
  const rpcMock = vi.fn()
  const fakeDb = {
    rpc: rpcMock,
    from: vi.fn((table: string) => {
      if (table === 'contacts') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({ data: null })),
              })),
            })),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: { id: 'contact-1' } })),
            })),
          })),
        }
      }
      return {
        select: vi.fn(),
        insert: vi.fn(),
      }
    }),
  }

  return {
    resolveAccountMock: vi.fn(),
    loadAiConfigMock: vi.fn(),
    retrieveKnowledgeMock: vi.fn(),
    generateReplyMock: vi.fn(),
    logAiUsageMock: vi.fn(),
    fetchBallxStoreContextMock: vi.fn(),
    emitPartnerWebhookMock: vi.fn(),
    rpcMock,
    fakeDb,
  }
})

vi.mock('@/lib/ai/admin-client', () => ({ supabaseAdmin: () => fakeDb }))
vi.mock('@/lib/partner/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/partner/auth')>(
    '@/lib/partner/auth',
  )
  return { ...actual, resolvePartnerAccount: resolveAccountMock }
})
vi.mock('@/lib/ai/config', () => ({ loadAiConfig: loadAiConfigMock }))
vi.mock('@/lib/ai/knowledge', () => ({
  retrieveKnowledge: retrieveKnowledgeMock,
}))
vi.mock('@/lib/ai/generate', () => ({ generateReply: generateReplyMock }))
vi.mock('@/lib/ai/usage', () => ({ logAiUsage: logAiUsageMock }))
vi.mock('@/lib/partner/ballx-store-tools', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/partner/ballx-store-tools')
  >('@/lib/partner/ballx-store-tools')
  return { ...actual, fetchBallxStoreContext: fetchBallxStoreContextMock }
})
vi.mock('@/lib/partner/webhooks', () => ({
  emitPartnerWebhook: emitPartnerWebhookMock,
}))

import { POST } from './route'

const TEST_KEY = 'test-partner-api-key'

function makeReq(body: Record<string, unknown>) {
  return new Request('http://localhost/api/partner/v1/webchat/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Partner-Api-Key': TEST_KEY,
    },
    body: JSON.stringify(body),
  })
}

const BASE_AI_CONFIG = {
  provider: 'gemini' as const,
  model: 'gemini-2.5-flash-lite',
  baseUrl: null,
  apiKey: 'fake-key',
  systemPrompt: 'Assistente BALLX',
  isActive: true,
  autoReplyEnabled: true,
  autoReplyMaxPerConversation: 10,
  handoffAgentId: null,
  embeddingsApiKey: null,
}

describe('POST /api/partner/v1/webchat/messages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.BALLX_PARTNER_API_KEY = TEST_KEY
    loadAiConfigMock.mockResolvedValue(BASE_AI_CONFIG)
    retrieveKnowledgeMock.mockResolvedValue(['Frete grátis acima de R$ 299.'])
    fetchBallxStoreContextMock.mockResolvedValue('### Verified BALLX Store Data\nOrder #123 shipped')
    emitPartnerWebhookMock.mockResolvedValue({ delivered: true, deliveryId: 'wh_1' })
    logAiUsageMock.mockResolvedValue(undefined)
  })

  it('answers via Gemini RAG + BALLX store context, logs exact tokens, captures lead, and includes branding', async () => {
    resolveAccountMock.mockResolvedValueOnce({
      id: 'acct-ballx',
      name: 'BALLX Store',
      owner_user_id: 'owner-1',
      partner_source: 'ballx',
      external_merchant_id: 'ballx-store',
      partner_plan: 'internal_ballx',
      partner_status: 'active',
      ai_monthly_reply_limit: null,
      ai_monthly_replies_used: 0,
      ai_extra_credits: 0,
      ai_quota_period_start: '2026-12-01T00:00:00Z',
      use_platform_ai: true,
      locale: 'pt',
      partner_config: {
        bot_api_enabled: true,
        whatsapp_handoff_number: '+55 11 99999-8888',
      },
    })
    generateReplyMock.mockResolvedValueOnce({
      text: 'Seu pedido #123 já foi enviado!',
      handoff: false,
      usage: { promptTokens: 400, completionTokens: 100, totalTokens: 500 },
    })

    const res = await POST(
      makeReq({
        merchant_id: 'ballx-store',
        session_id: 'sess-web-1',
        message: 'Qual o status do meu pedido?',
        channel: 'ballx_web',
        visitor: {
          name: 'Maria',
          email: 'maria@example.com',
          verified_phone: '+55 (11) 98888-7777',
          page_url: 'https://teste.ballx.store/meus-pedidos',
        },
      }),
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.reply).toBe('Seu pedido #123 já foi enviado!')
    expect(json.handoff).toBe(false)
    expect(json.usage.total_tokens).toBe(500)
    expect(json.estimated_actual_cost_usd).toBeGreaterThan(0)
    expect(json.whatsapp_handoff_url).toBe('https://wa.me/5511999998888')
    expect(json.branding.powered_by).toContain('WatBot')
    expect(rpcMock).not.toHaveBeenCalled()
    expect(fetchBallxStoreContextMock).toHaveBeenCalledWith({
      verifiedPhone: '5511988887777',
      messageText: 'Qual o status do meu pedido?',
      apiKey: undefined,
      isInternalBallx: true,
      productId: null,
      vendorId: null,
      orderId: null,
    })
    expect(logAiUsageMock).toHaveBeenCalled()
    expect(emitPartnerWebhookMock).toHaveBeenCalledWith(
      fakeDb,
      expect.objectContaining({ eventType: 'lead.created' }),
    )
  })

  it('returns warm Portuguese handoff fallback when model triggers handoff', async () => {
    resolveAccountMock.mockResolvedValueOnce({
      id: 'acct-ballx',
      name: 'BALLX Store',
      owner_user_id: 'owner-1',
      partner_source: 'ballx',
      external_merchant_id: 'ballx-store',
      partner_plan: 'internal_ballx',
      partner_status: 'active',
      ai_monthly_reply_limit: null,
      ai_monthly_replies_used: 0,
      ai_extra_credits: 0,
      ai_quota_period_start: '2026-12-01T00:00:00Z',
      use_platform_ai: true,
      locale: 'pt',
      partner_config: {},
    })
    generateReplyMock.mockResolvedValueOnce({
      text: '',
      handoff: true,
      usage: { promptTokens: 200, completionTokens: 10, totalTokens: 210 },
    })

    const res = await POST(
      makeReq({
        merchant_id: 'ballx-store',
        session_id: 'sess-web-2',
        message: 'Quero falar com um atendente',
      }),
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.handoff).toBe(true)
    expect(json.reply.length).toBeGreaterThan(10)
  })

  it('returns 429 and emits usage.exhausted when a capped merchant hits quota', async () => {
    resolveAccountMock.mockResolvedValueOnce({
      id: 'acct-merchant',
      name: 'Loja Beta',
      owner_user_id: 'owner-2',
      partner_source: 'ballx',
      external_merchant_id: 'dokan-beta',
      partner_plan: 'founders',
      partner_status: 'active',
      ai_monthly_reply_limit: 1000,
      ai_monthly_replies_used: 1000,
      ai_extra_credits: 0,
      ai_quota_period_start: '2026-12-01T00:00:00Z',
      use_platform_ai: true,
      locale: 'pt',
      partner_config: {},
    })
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          allowed: false,
          used: 1000,
          total_limit: 1000,
          crossed_90: false,
          just_exhausted: true,
        },
      ],
      error: null,
    })

    const res = await POST(
      makeReq({
        merchant_id: 'dokan-beta',
        session_id: 'sess-web-3',
        message: 'Tem estoque?',
      }),
    )

    expect(res.status).toBe(429)
    const json = await res.json()
    expect(json.code).toBe('quota_exhausted')
    expect(emitPartnerWebhookMock).toHaveBeenCalledWith(
      fakeDb,
      expect.objectContaining({ eventType: 'usage.exhausted' }),
    )
    expect(generateReplyMock).not.toHaveBeenCalled()
  })
})
