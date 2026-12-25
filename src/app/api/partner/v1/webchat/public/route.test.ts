import { beforeEach, describe, expect, it, vi } from 'vitest'

let mockAccount: Record<string, unknown> | null = null
const generateReplyMock = vi.fn()
const loadAiConfigMock = vi.fn()
const retrieveKnowledgeMock = vi.fn()
const logAiUsageMock = vi.fn()
const rpcMock = vi.fn()

const fakeDb = {
  from: () => ({
    select: () => ({
      eq: () => ({
        filter: () => ({
          maybeSingle: async () => ({ data: mockAccount, error: null }),
        }),
      }),
      is: () => ({
        filter: () => ({
          maybeSingle: async () => ({ data: mockAccount, error: null }),
        }),
      }),
    }),
  }),
  rpc: (...args: unknown[]) => rpcMock(...args),
}

vi.mock('@/lib/ai/admin-client', () => ({ supabaseAdmin: () => fakeDb }))
vi.mock('@/lib/ai/config', () => ({ loadAiConfig: (...args: unknown[]) => loadAiConfigMock(...args) }))
vi.mock('@/lib/ai/knowledge', () => ({ retrieveKnowledge: (...args: unknown[]) => retrieveKnowledgeMock(...args) }))
vi.mock('@/lib/ai/generate', () => ({ generateReply: (...args: unknown[]) => generateReplyMock(...args) }))
vi.mock('@/lib/ai/usage', () => ({ logAiUsage: (...args: unknown[]) => logAiUsageMock(...args) }))
vi.mock('@/lib/partner/webhooks', () => ({ emitPartnerWebhook: vi.fn() }))

import { GET, isOriginAllowed, POST } from './route'
import {
  EXTERNAL_WOO_CONNECTOR_ENABLED,
  resolveExternalWooConfig,
} from '@/lib/partner/external-woo-tools'

describe('Function 3: /api/partner/v1/webchat/public', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAccount = {
      id: 'acct-biz',
      name: 'Alpha Bolas',
      partner_source: 'ballx',
      external_merchant_id: 'wp-87',
      partner_plan: 'business',
      partner_status: 'active',
      ai_monthly_reply_limit: 3000,
      locale: 'pt',
      partner_config: {
        external_widget_enabled: true,
        external_widget_key: 'bxw_pub_1234567890abcdef1234567890abcdef',
        external_widget_domains: ['alpha-bolas.com.br', '*.lojaalpha.com.br'],
        external_widget_title: 'Alpha Bolas IA',
        ballx_phone: '5519999990087',
      },
    }
    loadAiConfigMock.mockResolvedValue({
      provider: 'gemini',
      model: 'gemini-2.5-flash-lite',
      apiKey: 'k',
      systemPrompt: 'Seja educado.',
    })
    retrieveKnowledgeMock.mockResolvedValue([])
    rpcMock.mockResolvedValue({ data: [{ allowed: true, used: 10, total_limit: 3000 }], error: null })
    generateReplyMock.mockResolvedValue({ text: 'Temos bolas oficiais em estoque!', handoff: false, usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 } })
  })

  it('matches exact and wildcard allowlisted domains only', () => {
    expect(isOriginAllowed('https://alpha-bolas.com.br', ['alpha-bolas.com.br'])).toBe(true)
    expect(isOriginAllowed('https://shop.lojaalpha.com.br', ['*.lojaalpha.com.br'])).toBe(true)
    expect(isOriginAllowed('https://evil.com', ['alpha-bolas.com.br'])).toBe(false)
    expect(isOriginAllowed(null, ['alpha-bolas.com.br'])).toBe(false)
  })

  it('rejects unlisted origins with 403 origin_not_allowed', async () => {
    const res = await GET(
      new Request('https://watbot.test/api/partner/v1/webchat/public?key=bxw_pub_1234567890abcdef1234567890abcdef', {
        headers: { Origin: 'https://evil.example' },
      }),
    )
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.code).toBe('origin_not_allowed')
  })

  it('returns default WatBot • Sell Tech branding on valid GET', async () => {
    const res = await GET(
      new Request('https://watbot.test/api/partner/v1/webchat/public?key=bxw_pub_1234567890abcdef1234567890abcdef', {
        headers: { Origin: 'https://alpha-bolas.com.br' },
      }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://alpha-bolas.com.br')
    const json = await res.json()
    expect(json.branding.text).toBe('Powered by WatBot • Sell Tech')
  })

  it('blocks Pro plans with 403 plan_upgrade_required', async () => {
    mockAccount = { ...mockAccount!, partner_plan: 'pro' }
    const res = await POST(
      new Request('https://watbot.test/api/partner/v1/webchat/public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://alpha-bolas.com.br',
          'X-WatBot-Widget-Key': 'bxw_pub_1234567890abcdef1234567890abcdef',
        },
        body: JSON.stringify({ session_id: 's1', message: 'Oi' }),
      }),
    )
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.code).toBe('plan_upgrade_required')
  })

  it('consumes shared monthly quota and returns AI reply on valid POST', async () => {
    const res = await POST(
      new Request('https://watbot.test/api/partner/v1/webchat/public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://alpha-bolas.com.br',
          'X-WatBot-Widget-Key': 'bxw_pub_1234567890abcdef1234567890abcdef',
        },
        body: JSON.stringify({ session_id: 's-ok', message: 'Vocês têm bola de futebol?' }),
      }),
    )
    expect(res.status).toBe(200)
    expect(rpcMock).toHaveBeenCalledWith('consume_partner_ai_reply', { p_account_id: 'acct-biz' })
    const json = await res.json()
    expect(json.reply).toBe('Temos bolas oficiais em estoque!')
    expect(json.branding.text).toBe('Powered by WatBot • Sell Tech')
  })

  it('keeps external WooCommerce connector disabled in v7.0.0', async () => {
    expect(EXTERNAL_WOO_CONNECTOR_ENABLED).toBe(false)
    expect(
      resolveExternalWooConfig({
        external_wc_url: 'https://alpha-bolas.com.br',
        external_wc_ck_enc: 'aa:bb:cc',
        external_wc_cs_enc: 'dd:ee:ff',
      }),
    ).toBeNull()

    mockAccount = {
      ...mockAccount!,
      partner_config: {
        ...(mockAccount!.partner_config as Record<string, unknown>),
        external_wc_url: 'https://alpha-bolas.com.br',
        external_wc_ck_enc: 'aa:bb:cc',
        external_wc_cs_enc: 'dd:ee:ff',
      },
    }

    const res = await POST(
      new Request('https://watbot.test/api/partner/v1/webchat/public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://alpha-bolas.com.br',
          'X-WatBot-Widget-Key': 'bxw_pub_1234567890abcdef1234567890abcdef',
        },
        body: JSON.stringify({ session_id: 's-no-woo', message: 'Buscar produto' }),
      }),
    )
    expect(res.status).toBe(200)
    const passedArgs = generateReplyMock.mock.calls[0]?.[0] as { tools?: { declarations?: Array<{ name: string }> } }
    const declNames = (passedArgs?.tools?.declarations ?? []).map((d) => d.name)
    expect(declNames.some((n) => n.startsWith('external_woo_'))).toBe(false)
  })

  it('supports core WatBot wb_pub_ widget keys on wildcard * domains during active trial', async () => {
    mockAccount = {
      id: 'acct-core-1',
      name: 'Sell Tech Demo',
      status: 'active',
      partner_source: null,
      subscription_plan: 'trial',
      subscription_status: 'trialing',
      subscription_ends_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      partner_config: {
        external_widget_enabled: true,
        external_widget_key: 'wb_pub_1234567890abcdef1234567890abcdef',
        external_widget_domains: ['*'],
        external_widget_title: 'Sell Tech Help',
        whatsapp_handoff_number: '918107734889',
      },
    }

    const res = await GET(
      new Request('https://watbot.test/api/partner/v1/webchat/public?key=wb_pub_1234567890abcdef1234567890abcdef', {
        headers: { Origin: 'https://any-customer-site.com' },
      }),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.enabled).toBe(true)
    expect(json.title).toBe('Sell Tech Help')
    expect(json.branding.text).toBe('Powered by WatBot • Sell Tech')
  })

  it('pauses core WatBot widget POST when 7-day trial is expired', async () => {
    mockAccount = {
      id: 'acct-core-exp',
      name: 'Expired Trial Co',
      status: 'active',
      partner_source: null,
      subscription_plan: 'trial',
      subscription_status: 'trialing',
      subscription_ends_at: new Date(Date.now() - 86_400_000).toISOString(),
      partner_config: {
        external_widget_enabled: true,
        external_widget_key: 'wb_pub_expired1234567890abcdef1234567890',
        external_widget_domains: ['*'],
      },
    }

    const res = await POST(
      new Request('https://watbot.test/api/partner/v1/webchat/public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://customer-site.com',
          'X-WatBot-Widget-Key': 'wb_pub_expired1234567890abcdef1234567890',
        },
        body: JSON.stringify({ session_id: 's-exp', message: 'Hello?' }),
      }),
    )
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.code).toBe('trial_expired')
  })

  it('falls back gracefully to WhatsApp handoff when core account has no AI key', async () => {
    loadAiConfigMock.mockResolvedValueOnce(null)
    mockAccount = {
      id: 'acct-core-noai',
      name: 'No AI Co',
      status: 'active',
      partner_source: null,
      subscription_plan: 'annual',
      subscription_status: 'active',
      subscription_ends_at: new Date(Date.now() + 180 * 86_400_000).toISOString(),
      partner_config: {
        external_widget_enabled: true,
        external_widget_key: 'wb_pub_noai1234567890abcdef1234567890ab',
        external_widget_domains: ['*'],
        whatsapp_handoff_number: '918107734889',
      },
    }

    const res = await POST(
      new Request('https://watbot.test/api/partner/v1/webchat/public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://customer-site.com',
          'X-WatBot-Widget-Key': 'wb_pub_noai1234567890abcdef1234567890ab',
        },
        body: JSON.stringify({ session_id: 's-noai', message: 'Hello?' }),
      }),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.handoff).toBe(true)
    expect(json.whatsapp_handoff_url).toBe('https://wa.me/918107734889')
  })
})
