import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  provisionMock,
  issueSsoMock,
  issueOnboardingMock,
  fakeDb,
} = vi.hoisted(() => ({
  provisionMock: vi.fn(),
  issueSsoMock: vi.fn(),
  issueOnboardingMock: vi.fn(),
  fakeDb: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: null })),
            })),
          })),
        })),
      })),
      upsert: vi.fn(() => Promise.resolve({ error: null })),
    })),
  },
}))

vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => fakeDb,
}))

vi.mock('@/lib/partner/provision-merchant', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/partner/provision-merchant')
  >('@/lib/partner/provision-merchant')
  return {
    ...actual,
    provisionPartnerMerchant: provisionMock,
    issuePartnerSsoSession: issueSsoMock,
    issuePartnerOnboardingLink: issueOnboardingMock,
  }
})

import { POST } from './route'

const TEST_KEY = 'test-partner-api-key'

function makeRequest(body: Record<string, unknown>, apiKey: string | null = TEST_KEY) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers['X-Partner-Api-Key'] = apiKey
  return new Request('http://localhost/api/partner/v1/connect', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

describe('POST /api/partner/v1/connect', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.BALLX_PARTNER_API_KEY = TEST_KEY
  })

  it('rejects requests without a valid partner API key (401)', async () => {
    const res = await POST(
      makeRequest(
        {
          external_merchant_id: 'dokan-1',
          email: 'loja@ballx.store',
          business_name: 'Loja Teste',
        },
        null,
      ),
    )
    expect(res.status).toBe(401)
  })

  it('provisions a new merchant with BALLX credentials and issues dashboard SSO (201)', async () => {
    provisionMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      created: true,
      merchant: {
        account_id: 'acct-123',
        external_merchant_id: 'dokan-123',
        owner_user_id: 'user-123',
        business_name: 'Loja Alpha',
        plan: 'founders',
        status: 'active',
        ai_monthly_reply_limit: 1000,
        ai_monthly_replies_used: 0,
        ai_extra_credits: 0,
        locale: 'pt',
      },
    })
    issueSsoMock.mockResolvedValueOnce({
      ok: true,
      url: 'https://watbot.selltechindproductions.in/auth/partner-sso?token=abc',
      expires_at: '2026-12-20T00:00:00.000Z',
      redirect_path: '/dashboard',
    })

    const res = await POST(
      makeRequest({
        external_merchant_id: 'dokan-123',
        email: 'alpha@ballx.store',
        business_name: 'Loja Alpha',
        ballx_username: 'alpha_store',
        password: 'BallxUserPass123!',
        flow: 'dashboard',
      }),
    )

    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.created).toBe(true)
    expect(json.flow).toBe('dashboard')
    expect(json.sso_url).toContain('/auth/partner-sso?token=abc')
    expect(json.onboarding_url).toBeNull()
    expect(provisionMock).toHaveBeenCalledWith(
      fakeDb,
      'ballx',
      expect.objectContaining({
        external_merchant_id: 'dokan-123',
        email: 'alpha@ballx.store',
        ballx_username: 'alpha_store',
        password: 'BallxUserPass123!',
      }),
    )
  })

  it('links SSO redirect straight into /connect/whatsapp?token=... for whatsapp_onboarding flow', async () => {
    provisionMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      created: false,
      merchant: {
        account_id: 'acct-123',
        external_merchant_id: 'dokan-123',
        owner_user_id: 'user-123',
        business_name: 'Loja Alpha',
        plan: 'founders',
        status: 'active',
        ai_monthly_reply_limit: 1000,
        ai_monthly_replies_used: 12,
        ai_extra_credits: 0,
        locale: 'pt',
      },
    })
    issueOnboardingMock.mockResolvedValueOnce({
      ok: true,
      url: 'https://watbot.selltechindproductions.in/connect/whatsapp?token=onb123',
      relative_path: '/connect/whatsapp?token=onb123',
      expires_at: '2026-12-20T00:30:00.000Z',
      coexistence_default: true,
    })
    issueSsoMock.mockResolvedValueOnce({
      ok: true,
      url: 'https://watbot.selltechindproductions.in/auth/partner-sso?token=sso456',
      expires_at: '2026-12-20T00:05:00.000Z',
      redirect_path: '/connect/whatsapp?token=onb123',
    })

    const res = await POST(
      makeRequest({
        external_merchant_id: 'dokan-123',
        email: 'alpha@ballx.store',
        business_name: 'Loja Alpha',
        flow: 'whatsapp_onboarding',
        return_url: 'https://teste.ballx.store/painel-do-vendedor/whatsapp-pro/',
      }),
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.flow).toBe('whatsapp_onboarding')
    expect(json.onboarding_url).toContain('/connect/whatsapp?token=onb123')
    expect(json.redirect_path).toBe('/connect/whatsapp?token=onb123')
    expect(issueSsoMock).toHaveBeenCalledWith(fakeDb, {
      accountId: 'acct-123',
      userId: 'user-123',
      redirectPath: '/connect/whatsapp?token=onb123',
    })
  })

  it('rejects canceled workspaces (403)', async () => {
    provisionMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      created: false,
      merchant: {
        account_id: 'acct-999',
        external_merchant_id: 'dokan-999',
        owner_user_id: 'user-999',
        business_name: 'Loja Cancelada',
        plan: 'founders',
        status: 'canceled',
        ai_monthly_reply_limit: 1000,
        ai_monthly_replies_used: 0,
        ai_extra_credits: 0,
        locale: 'pt',
      },
    })

    const res = await POST(
      makeRequest({
        external_merchant_id: 'dokan-999',
        email: 'cancel@ballx.store',
        business_name: 'Loja Cancelada',
      }),
    )

    expect(res.status).toBe(403)
    expect(issueSsoMock).not.toHaveBeenCalled()
  })
})
