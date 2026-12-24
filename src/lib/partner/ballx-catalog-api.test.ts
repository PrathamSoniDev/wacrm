import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildBallxSalesSystemInstruction,
  createReadyCart,
  executeBallxCatalogTool,
  getAllowedCatalogTools,
  getProductOptions,
  searchProducts,
} from './ballx-catalog-api'
import { extractOrderId, fetchBallxStoreContext } from './ballx-store-tools'

describe('ballx-catalog-api (Function 4)', () => {
  const cfg = {
    baseUrl: 'https://teste.ballx.store/wp-json/ballx-bot/v1',
    apiKey: 'test-bot-key',
  }

  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.BALLX_BOT_API_KEY
    delete process.env.BALLX_BOT_API_BASE_URL
  })

  it('gates catalog tools strictly by plan (Pro vs Business)', () => {
    expect(getAllowedCatalogTools('pro')).toEqual([
      'ballx_get_store',
      'ballx_get_socio',
    ])
    expect(getAllowedCatalogTools('founders')).toEqual([
      'ballx_get_store',
      'ballx_get_socio',
    ])
    expect(getAllowedCatalogTools('business')).toContain('ballx_search_products')
    expect(getAllowedCatalogTools('business')).toContain('ballx_create_cart')
    expect(getAllowedCatalogTools('business_pilot')).toContain('ballx_create_cart')
  })

  it('blocks Business-only tools when executed on a Pro plan', async () => {
    const res = await executeBallxCatalogTool(
      'ballx_create_cart',
      { itens: [{ produto: 10, qtd: 1 }] },
      { cfg, vendorId: 77, plan: 'pro' },
    )
    expect(res.ok).toBe(false)
    expect(res.error).toBe('tool_not_allowed_for_plan')
  })

  it('appends ?loja=<vendorId> and X-BALLX-Bot-Key on GET and POST requests', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    )

    await searchProducts(cfg, 77, 'camisa azul')
    await getProductOptions(cfg, 77, 123)
    await createReadyCart(cfg, 77, [{ produto: 123, qtd: 2, opcoes: { cores: 'Azul' } }])

    expect(spy).toHaveBeenCalledTimes(3)

    const [u1, o1] = spy.mock.calls[0]
    expect(String(u1)).toBe(
      'https://teste.ballx.store/wp-json/ballx-bot/v1/produtos?loja=77&busca=camisa%20azul',
    )
    expect((o1?.headers as Record<string, string>)['X-BALLX-Bot-Key']).toBe('test-bot-key')

    const [u2, o2] = spy.mock.calls[1]
    expect(String(u2)).toBe(
      'https://teste.ballx.store/wp-json/ballx-bot/v1/produto-opcoes?loja=77&produto=123',
    )
    expect(o2?.cache).toBe('no-store')

    const [u3, o3] = spy.mock.calls[2]
    expect(String(u3)).toBe(
      'https://teste.ballx.store/wp-json/ballx-bot/v1/carrinho?loja=77',
    )
    expect(o3?.method).toBe('POST')
    expect(JSON.parse(String(o3?.body))).toEqual({
      itens: [{ produto: 123, qtd: 2, opcoes: { cores: 'Azul' } }],
    })
  })

  it('includes all 9 motivo codes in Business sales instructions', () => {
    const text = buildBallxSalesSystemInstruction('business_pilot')
    for (const code of [
      'estoque_insuficiente',
      'sem_estoque',
      'opcao_invalida',
      'falta_opcao',
      'produto_inexistente',
      'produto_de_outra_loja',
      'produto_indisponivel',
      'produto_variavel_nao_suportado',
      'nenhum_item_disponivel',
    ]) {
      expect(text).toContain(code)
    }
  })

  it('never falls back to global BALLX_BOT_API_KEY for non-internal merchant (Function 1)', async () => {
    process.env.BALLX_BOT_API_BASE_URL = 'https://teste.ballx.store/wp-json/ballx-watbot/v1'
    process.env.BALLX_BOT_API_KEY = 'global-secret-key'
    const spy = vi.spyOn(globalThis, 'fetch')

    const res = await fetchBallxStoreContext({
      verifiedPhone: '5511999998888',
      messageText: 'qual status do meu pedido?',
      isInternalBallx: false,
      apiKey: undefined,
    })

    expect(res).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('extracts order IDs safely for Function 2 seller handoff', () => {
    expect(extractOrderId('cadê meu pedido #45821?')).toBe('45821')
    expect(extractOrderId('status da compra 99123')).toBe('99123')
    expect(extractOrderId('quero saber sobre rifa')).toBeNull()
  })
})
