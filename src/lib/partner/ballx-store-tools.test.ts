import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  detectBallxIntent,
  fetchBallxStoreContext,
  normalizeVerifiedPhone,
} from './ballx-store-tools'

describe('BALLX store lookup tools', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('detects Portuguese and English intents accurately', () => {
    expect(detectBallxIntent('Cadê meu pedido #123?')).toBe('order_status')
    expect(detectBallxIntent('Quero ver meus bilhetes da rifa')).toBe(
      'raffle_tickets',
    )
    expect(detectBallxIntent('Qual o resultado do sorteio?')).toBe(
      'raffle_result',
    )
    expect(detectBallxIntent('Quais parceiros têm desconto?')).toBe('partners')
    expect(detectBallxIntent('Qual o horário e endereço da loja?')).toBe(
      'store_contact',
    )
    expect(detectBallxIntent('Olá, tudo bem?')).toBeNull()
  })

  it('injects ONLY verified WhatsApp phone and ignores numbers typed in text', async () => {
    let calledUrl = ''
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        calledUrl = url
        return Promise.resolve(
          new Response(JSON.stringify({ order_id: 99, status: 'shipped' }), {
            status: 200,
          }),
        )
      }),
    )

    const context = await fetchBallxStoreContext({
      verifiedPhone: '+55 (11) 98888-7777',
      messageText: 'Veja o pedido do número +55 11 00000-0000 por favor',
      baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1',
      apiKey: 'bot-key',
    })

    expect(calledUrl).toBe(
      'https://ballx.store/wp-json/ballx-bot/v1/order-status?phone=5511988887777',
    )
    expect(context).toContain('Customer Verified Phone: 5511988887777')
    expect(context).toContain('"status":"shipped"')
  })

  it('normalizes verified phones to digits only', () => {
    expect(normalizeVerifiedPhone('+55 (11) 99999-1234')).toBe('5511999991234')
  })

  it('sends Basic Auth alongside X-Ballx-Bot-Key when BALLX_STAGING_BASIC_AUTH is set', async () => {
    const prev = process.env.BALLX_STAGING_BASIC_AUTH
    process.env.BALLX_STAGING_BASIC_AUTH = 'stage_user:stage_pass'
    let capturedHeaders: Record<string, string> = {}

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>
        return Promise.resolve(new Response(JSON.stringify({ partners: [] }), { status: 200 }))
      }),
    )

    try {
      await fetchBallxStoreContext({
        verifiedPhone: '',
        messageText: 'Quais parceiros têm desconto?',
        baseUrl: 'https://teste.ballx.store/wp-json/ballx-watbot/v1',
        apiKey: 'bot-key-xyz',
      })
      expect(capturedHeaders.Authorization).toBe(
        `Basic ${Buffer.from('stage_user:stage_pass').toString('base64')}`,
      )
      expect(capturedHeaders['X-Ballx-Bot-Key']).toBe('bot-key-xyz')
    } finally {
      if (prev === undefined) delete process.env.BALLX_STAGING_BASIC_AUTH
      else process.env.BALLX_STAGING_BASIC_AUTH = prev
    }
  })
})
