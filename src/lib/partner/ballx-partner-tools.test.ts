import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  createBallxPartnerToolsRuntime,
  executeBallxPartnerTool,
  mergeGeminiToolRuntimes,
} from './ballx-partner-tools'

afterEach(() => vi.unstubAllGlobals())

describe('ballx-partner-tools', () => {
  it('lists dynamic partner tools via GET /ferramentas with loja and parceiro', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ ferramentas: [{ ferramenta: 'reserva', acao: 'equipe' }] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const onToolCall = vi.fn()
    const res = await executeBallxPartnerTool(
      'ballx_list_partner_tools',
      { parceiro: '123' },
      {
        cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
        loja: 87,
        defaultPartnerId: 87,
        onToolCall,
      },
    )
    expect(res.ok).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ballx.store/wp-json/ballx-bot/v1/ferramentas?loja=87&parceiro=123',
    )
    expect(onToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ toolName: 'ballx_list_partner_tools', ok: true }),
    )
  })

  it('runs a dynamic partner action with loja, numeric parceiro, telefone, and Reserva 1.8.0 payload', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, texto: 'Horários encontrados' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await executeBallxPartnerTool(
      'ballx_run_partner_tool',
      {
        parceiro: '123',
        ferramenta: 'reserva',
        acao: 'equipe',
        dados: { servico: 456, data: '2027-01-10' },
      },
      {
        cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
        loja: 87,
        defaultPartnerId: 87,
        customerPhone: '+55 (19) 99999-9999',
      },
    )

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://ballx.store/wp-json/ballx-bot/v1/ferramenta/acao?loja=87')
    expect(JSON.parse(init.body as string)).toEqual({
      ferramenta: 'reserva',
      acao: 'equipe',
      dados: { servico: 456, data: '2027-01-10' },
      parceiro: 123,
      telefone: '5519999999999',
    })

    await executeBallxPartnerTool(
      'ballx_run_partner_tool',
      {
        parceiro: '123',
        ferramenta: 'reserva',
        acao: 'reservar',
        dados: {
          servico: 456,
          inicio: '2027-01-10 14:00',
          nome: 'Carlos',
          profissional: 7,
          tem_ballx: true,
          carro_ok: true,
        },
      },
      {
        cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
        loja: 87,
        customerPhone: '5519999999999',
      },
    )

    const [, init2] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(JSON.parse(init2.body as string)).toEqual({
      ferramenta: 'reserva',
      acao: 'reservar',
      dados: {
        servico: 456,
        inicio: '2027-01-10 14:00',
        nome: 'Carlos',
        profissional: 7,
        tem_ballx: true,
        carro_ok: true,
      },
      parceiro: 123,
      telefone: '5519999999999',
    })
  })

  it('finds nearby partners by cep or lat/lng via GET /parceiros/perto with loja', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ parceiros: [{ id: 1, nome: 'Barbearia Central' }] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const resCep = await executeBallxPartnerTool(
      'ballx_find_nearby_partners',
      { cep: '13010-000' },
      { cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' }, loja: 87 },
    )
    expect(resCep.ok).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ballx.store/wp-json/ballx-bot/v1/parceiros/perto?loja=87&cep=13010000',
    )

    const resGeo = await executeBallxPartnerTool(
      'ballx_find_nearby_partners',
      { lat: -23.55, lng: -46.63, servico: 'guincho' },
      { cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' }, loja: 87 },
    )
    expect(resGeo.ok).toBe(true)
    expect(fetchMock.mock.calls[1][0]).toContain(
      '/parceiros/perto?loja=87&lat=-23.55&lng=-46.63&servico=guincho',
    )

    const bad = await executeBallxPartnerTool(
      'ballx_find_nearby_partners',
      {},
      { cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' } },
    )
    expect(bad.ok).toBe(false)
  })

  it('merges multiple Gemini tool runtimes cleanly', async () => {
    const r1 = createBallxPartnerToolsRuntime({
      cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
    })
    const r2 = {
      declarations: [{ name: 'dummy_tool', description: 'test' }],
      maxHops: 4,
      execute: async () => ({ ok: true, hit: 'r2' }),
    }
    const merged = mergeGeminiToolRuntimes([r1, r2])!
    expect(merged.declarations.length).toBe(4)
    expect(merged.maxHops).toBe(6)
    expect(await merged.execute('dummy_tool', {})).toEqual({ ok: true, hit: 'r2' })
  })
})
