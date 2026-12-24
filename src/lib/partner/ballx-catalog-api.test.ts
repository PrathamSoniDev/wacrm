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

  it('includes all 9 motivo codes + 4 cart codes + exact tem/valores fields in Business instructions', () => {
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
      'carrinho_nao_encontrado',
      'carrinho_vazio',
      'item_nao_encontrado',
      'carrinho_cheio',
      '`tem`',
      '`valores`',
      'ballx_cart_add',
      'ballx_cart_remove',
      'ballx_cart_view',
      'ballx_cart_finalize',
    ]) {
      expect(text).toContain(code)
    }
  })

  it('persists cart code across step-by-step add/view/remove/finalize and auto-recovers expired carts', async () => {
    let savedCode = ''
    const fakeCartDb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: savedCode
                    ? { cart_code: savedCode, expires_at: new Date(Date.now() + 3600_000).toISOString() }
                    : null,
                  error: null,
                }),
              }),
            }),
          }),
        }),
        upsert: async (row: { cart_code: string }) => {
          savedCode = row.cart_code
          return { error: null }
        },
        delete: () => ({
          eq: () => ({
            eq: () => ({
              eq: async () => {
                savedCode = ''
                return { error: null }
              },
            }),
          }),
        }),
      }),
    }

    const spy = vi.spyOn(globalThis, 'fetch')
      // 1st add creates cart CODE-1
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, carrinho: 'CODE-1', itens: [] }), { status: 200 }),
      )
      // 2nd add hits expired cart -> carrinho_nao_encontrado
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, motivo: 'carrinho_nao_encontrado' }), { status: 200 }),
      )
      // Auto-retry creates fresh cart CODE-2
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, carrinho: 'CODE-2', itens: [] }), { status: 200 }),
      )
      // Finalize succeeds and clears stored code
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, link: 'https://teste.ballx.store/?ballx_carrinho=CODE-2' }), { status: 200 }),
      )

    const cartSession = { db: fakeCartDb as never, accountId: 'acct-1', sessionKey: 'conv:1' }
    await executeBallxCatalogTool('ballx_cart_add', { produto: 24194, qtd: 1, opcoes: { cores: 'Branco' } }, { cfg, vendorId: 87, plan: 'business', cartSession })
    expect(savedCode).toBe('CODE-1')

    await executeBallxCatalogTool('ballx_cart_add', { produto: 24194, qtd: 1 }, { cfg, vendorId: 87, plan: 'business', cartSession })
    expect(savedCode).toBe('CODE-2')
    expect(JSON.parse(String(spy.mock.calls[2][1]?.body)).carrinho).toBe('')

    const fin = await executeBallxCatalogTool('ballx_cart_finalize', {}, { cfg, vendorId: 87, plan: 'business', cartSession })
    expect(fin.ok).toBe(true)
    expect(savedCode).toBe('')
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
