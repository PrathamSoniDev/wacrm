import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  executeBallxRaffleTool,
  fetchPendingRaffleNotices,
  markRaffleNoticesSeen,
} from './ballx-raffle-tools'

afterEach(() => vi.unstubAllGlobals())

describe('ballx-raffle-tools', () => {
  const cfg = { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'rk' }

  it('prevents store keys from requesting loja=todas', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ loja: 87, rifas: [] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await executeBallxRaffleTool(
      'ballx_list_raffles',
      { loja: 'todas' },
      { cfg, defaultLoja: '87', isPlatformKey: false },
    )
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ballx.store/wp-json/ballx-bot/v1/rifas?loja=87',
    )
  })

  it('allows platform key to query loja=todas and generates checkout links via POST', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, link: 'https://ballx.store/?ballx_raffle_checkout=123&qty=5' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await executeBallxRaffleTool(
      'ballx_list_raffles',
      { loja: 'todas' },
      { cfg, defaultLoja: 'todas', isPlatformKey: true },
    )
    expect(fetchMock.mock.calls[0][0]).toContain('/rifas?loja=todas')

    await executeBallxRaffleTool(
      'ballx_buy_raffle_link',
      { loja: '87', rifa: 123, qtd: 5 },
      { cfg, defaultLoja: 'todas', isPlatformKey: true },
    )
    const [url, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(url).toContain('/rifa/comprar?loja=87')
    expect(JSON.parse(init.body as string)).toEqual({ rifa: 123, qtd: 5 })
  })

  it('fetches pending notices and marks them seen', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          total: 1,
          avisos: [
            { aviso: 24188, rifa: 24188, situacao: 'encaminhando', texto: 'Parabéns!' },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, marcados: 1 }),
      })
    vi.stubGlobal('fetch', fetchMock)

    const notices = await fetchPendingRaffleNotices(cfg, '87', '+55 19 99999-9999')
    expect(notices).toHaveLength(1)
    expect(notices[0].texto).toBe('Parabéns!')
    expect(fetchMock.mock.calls[0][0]).toContain('/rifa/avisos?loja=87&telefone=5519999999999')

    const marked = await markRaffleNoticesSeen(cfg, '87', '+55 19 99999-9999', [24188])
    expect(marked).toBe(true)
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string)).toEqual({
      telefone: '5519999999999',
      avisos: [24188],
    })
  })
})
