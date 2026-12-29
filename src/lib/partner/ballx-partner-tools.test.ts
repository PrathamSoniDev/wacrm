import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  createBallxPartnerToolsRuntime,
  executeBallxPartnerTool,
  mergeGeminiToolRuntimes,
} from './ballx-partner-tools'

afterEach(() => vi.unstubAllGlobals())

describe('ballx-partner-tools', () => {
  it('lists dynamic partner tools via GET /ferramentas', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ ferramentas: [{ ferramenta: 'guincho', acao: 'cotar' }] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const onToolCall = vi.fn()
    const res = await executeBallxPartnerTool(
      'ballx_list_partner_tools',
      {},
      {
        cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
        defaultPartnerId: 87,
        onToolCall,
      },
    )
    expect(res.ok).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ballx.store/wp-json/ballx-bot/v1/ferramentas?parceiro=87',
    )
    expect(onToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ toolName: 'ballx_list_partner_tools', ok: true }),
    )
  })

  it('runs a dynamic partner action with lat/lng payload via POST /ferramenta/acao', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, valor: 'R$ 150,00' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await executeBallxPartnerTool(
      'ballx_run_partner_tool',
      {
        ferramenta: 'guincho',
        acao: 'cotar',
        dados: { lat: -23.55, lng: -46.63 },
      },
      {
        cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' },
        defaultPartnerId: 87,
      },
    )

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://ballx.store/wp-json/ballx-bot/v1/ferramenta/acao')
    expect(JSON.parse(init.body as string)).toEqual({
      ferramenta: 'guincho',
      acao: 'cotar',
      dados: { lat: -23.55, lng: -46.63 },
      parceiro: '87',
    })
  })

  it('finds nearby partners by lat/lng or cep via GET /parceiros/perto', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ parceiros: [{ id: 1, nome: 'Guincho Express' }] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await executeBallxPartnerTool(
      'ballx_find_nearby_partners',
      { lat: -23.55, lng: -46.63, servico: 'guincho' },
      { cfg: { baseUrl: 'https://ballx.store/wp-json/ballx-bot/v1', apiKey: 'k1' } },
    )
    expect(res.ok).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toContain('/parceiros/perto?lat=-23.55&lng=-46.63&servico=guincho')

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
