import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const h = vi.hoisted(() => ({
  verifyPhoneNumber: vi.fn(),
  listWabaPhoneNumbers: vi.fn(),
  subscribeWabaToApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
  emitPartnerWebhook: vi.fn(),
  encrypt: vi.fn((v: string) => `enc:${v}`),
}))

vi.mock('./meta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./meta-api')>()
  return {
    ...actual,
    verifyPhoneNumber: h.verifyPhoneNumber,
    listWabaPhoneNumbers: h.listWabaPhoneNumbers,
    subscribeWabaToApp: h.subscribeWabaToApp,
    registerPhoneNumber: h.registerPhoneNumber,
  }
})

vi.mock('./encryption', () => ({
  encrypt: h.encrypt,
}))

vi.mock('@/lib/partner/webhooks', () => ({
  emitPartnerWebhook: h.emitPartnerWebhook,
}))

import {
  completeEmbeddedSignupForAccount,
  EmbeddedSignupError,
  exchangeEmbeddedSignupCode,
} from './embedded-signup'

function makeMockDb(opts: {
  claimedByOther?: boolean
  disconnectedByOther?: boolean
  existingRow?: Record<string, unknown> | null
  partnerSource?: string | null
}) {
  const writes: Array<{ table: string; op: string; payload: Record<string, unknown> }> = []

  const db = {
    from: (table: string) => {
      if (table === 'whatsapp_config') {
        return {
          select: (cols: string) => {
            // conflict check selects 'account_id, status' with .eq().neq().maybeSingle()
            if (cols.startsWith('account_id')) {
              return {
                eq: () => ({
                  neq: () => ({
                    maybeSingle: () =>
                      Promise.resolve({
                        data: opts.claimedByOther
                          ? { account_id: 'other-acct', status: 'connected' }
                          : opts.disconnectedByOther
                            ? { account_id: 'other-acct', status: 'disconnected' }
                            : null,
                        error: null,
                      }),
                  }),
                }),
              }
            }
            return {
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: opts.existingRow ?? null,
                    error: null,
                  }),
              }),
            }
          },
          update: (payload: Record<string, unknown>) => ({
            eq: () => {
              writes.push({ table, op: 'update', payload })
              return Promise.resolve({ error: null })
            },
          }),
          insert: (payload: Record<string, unknown>) => {
            writes.push({ table, op: 'insert', payload })
            return Promise.resolve({ error: null })
          },
        }
      }
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: opts.partnerSource
                    ? {
                        partner_source: opts.partnerSource,
                        external_merchant_id: 'ext-1',
                      }
                    : { partner_source: null, external_merchant_id: null },
                  error: null,
                }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  return { db: db as unknown as SupabaseClient, writes }
}

describe('Meta Embedded Signup', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.META_APP_ID = 'app-123'
    process.env.META_APP_SECRET = 'secret-1,secret-2'
    vi.clearAllMocks()

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('/oauth/access_token')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ access_token: 'wa-token-xyz', token_type: 'bearer' }),
              { status: 200 },
            ),
          )
        }
        if (url.includes('/debug_token')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                data: {
                  granular_scopes: [
                    {
                      scope: 'whatsapp_business_management',
                      target_ids: ['999888777'],
                    },
                  ],
                },
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(new Response('{}', { status: 404 }))
      }),
    )

    h.verifyPhoneNumber.mockResolvedValue({
      id: '111222333',
      display_phone_number: '+55 11 99999-0000',
      verified_name: 'Loja Teste',
    })
    h.listWabaPhoneNumbers.mockResolvedValue([
      { id: '111222333', display_phone_number: '+55 11 99999-0000' },
    ])
    h.subscribeWabaToApp.mockResolvedValue(undefined)
    h.registerPhoneNumber.mockResolvedValue({
      success: true,
      alreadyRegistered: false,
    })
    h.emitPartnerWebhook.mockResolvedValue({ delivered: true, deliveryId: 'wh_1' })
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.unstubAllGlobals()
  })

  it('exchanges OAuth code via POST v25.0/oauth/access_token with optional redirect_uri', async () => {
    let capturedMethod = ''
    let capturedBody = ''
    let capturedUrl = ''

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        capturedUrl = url
        capturedMethod = init?.method ?? 'GET'
        capturedBody = String(init?.body ?? '')
        return Promise.resolve(
          new Response(
            JSON.stringify({ access_token: 'wa-token-xyz', token_type: 'bearer' }),
            { status: 200 },
          ),
        )
      }),
    )

    const res = await exchangeEmbeddedSignupCode({
      code: 'auth-code-1',
      appId: 'app-123',
      appSecret: 'secret-1',
      redirectUri: 'https://watbot.selltechindproductions.in/settings',
    })
    expect(res.accessToken).toBe('wa-token-xyz')
    expect(capturedUrl).toBe('https://graph.facebook.com/v25.0/oauth/access_token')
    expect(capturedMethod).toBe('POST')
    expect(JSON.parse(capturedBody)).toEqual({
      client_id: 'app-123',
      client_secret: 'secret-1',
      code: 'auth-code-1',
      redirect_uri: 'https://watbot.selltechindproductions.in/settings',
    })
  })

  it('completes Coexistence Embedded Signup without calling /register and notifies BALLX', async () => {
    const { db, writes } = makeMockDb({ partnerSource: 'ballx' })

    const res = await completeEmbeddedSignupForAccount({
      db,
      accountId: 'acct-1',
      actorUserId: 'user-1',
      code: 'auth-code-1',
      wabaId: null, // tests debug_token fallback discovery
      phoneNumberId: null, // tests listWabaPhoneNumbers fallback
      coexistence: true,
    })

    expect(res.success).toBe(true)
    expect(res.coexistence_enabled).toBe(true)
    expect(res.registered).toBe(true)
    expect(res.waba_id).toBe('999888777')
    expect(res.phone_number_id).toBe('111222333')
    expect(h.registerPhoneNumber).not.toHaveBeenCalled()
    expect(h.subscribeWabaToApp).toHaveBeenCalledWith({
      wabaId: '999888777',
      accessToken: 'wa-token-xyz',
    })
    expect(writes).toHaveLength(1)
    expect(writes[0].payload.connection_method).toBe('embedded_signup')
    expect(writes[0].payload.coexistence_enabled).toBe(true)
    expect(writes[0].payload.access_token).toBe('enc:wa-token-xyz')
    expect(h.emitPartnerWebhook).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        partnerSource: 'ballx',
        accountId: 'acct-1',
        eventType: 'merchant.whatsapp_connected',
      }),
    )
  })

  it('calls registerPhoneNumber in Cloud API mode when PIN is provided', async () => {
    const { db } = makeMockDb({ partnerSource: null })

    const res = await completeEmbeddedSignupForAccount({
      db,
      accountId: 'acct-1',
      actorUserId: 'user-1',
      code: 'auth-code-1',
      wabaId: '999888777',
      phoneNumberId: '111222333',
      coexistence: false,
      pin: '123456',
    })

    expect(res.success).toBe(true)
    expect(res.coexistence_enabled).toBe(false)
    expect(h.registerPhoneNumber).toHaveBeenCalledWith({
      phoneNumberId: '111222333',
      accessToken: 'wa-token-xyz',
      pin: '123456',
    })
  })

  it('rejects 409 when phone_number_id is already claimed by another workspace', async () => {
    const { db } = makeMockDb({ claimedByOther: true })

    await expect(
      completeEmbeddedSignupForAccount({
        db,
        accountId: 'acct-1',
        actorUserId: 'user-1',
        code: 'auth-code-1',
        wabaId: '999888777',
        phoneNumberId: '111222333',
      }),
    ).rejects.toMatchObject<Partial<EmbeddedSignupError>>({
      status: 409,
      code: 'phone_number_already_claimed',
    })
  })

  it('allows reclaiming phone_number_id when prior workspace row is disconnected', async () => {
    const { db } = makeMockDb({ disconnectedByOther: true })

    const res = await completeEmbeddedSignupForAccount({
      db,
      accountId: 'acct-1',
      actorUserId: 'user-1',
      code: 'auth-code-1',
      wabaId: '999888777',
      phoneNumberId: '111222333',
    })
    expect(res.success).toBe(true)
    expect(res.phone_number_id).toBe('111222333')
  })
})
