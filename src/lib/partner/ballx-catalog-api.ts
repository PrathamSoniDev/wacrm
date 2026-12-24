import type {
  GeminiFunctionDeclaration,
  GeminiToolRuntime,
} from '@/lib/ai/types'
import {
  clearActiveCartCode,
  getActiveCartCode,
  saveActiveCartCode,
  type CartSessionContext,
} from './ballx-cart-session'

export interface BallxCatalogConfig {
  baseUrl?: string | null
  apiKey?: string | null
  stagingBasicAuth?: string | null
}

export type BallxCatalogToolName =
  | 'ballx_get_store'
  | 'ballx_get_socio'
  | 'ballx_get_categories'
  | 'ballx_search_products'
  | 'ballx_get_category_link'
  | 'ballx_get_product_options'
  | 'ballx_cart_add'
  | 'ballx_cart_remove'
  | 'ballx_cart_view'
  | 'ballx_cart_finalize'
  | 'ballx_create_cart'

export interface BallxCartItemInput {
  produto: number
  qtd: number
  opcoes?: Record<string, string>
}

export const DEFAULT_BALLX_CATALOG_BASE_URL =
  'https://ballx.store/wp-json/ballx-bot/v1'

export function isBusinessCatalogPlan(plan: string | null | undefined): boolean {
  const normalized = (plan ?? '').trim().toLowerCase()
  return (
    normalized === 'business' ||
    normalized === 'business_pilot' ||
    normalized === 'internal_ballx'
  )
}

export function getAllowedCatalogTools(
  plan: string | null | undefined,
): BallxCatalogToolName[] {
  if (isBusinessCatalogPlan(plan)) {
    return [
      'ballx_get_store',
      'ballx_get_socio',
      'ballx_get_categories',
      'ballx_search_products',
      'ballx_get_category_link',
      'ballx_get_product_options',
      'ballx_cart_add',
      'ballx_cart_remove',
      'ballx_cart_view',
      'ballx_cart_finalize',
      'ballx_create_cart',
    ]
  }
  return ['ballx_get_store', 'ballx_get_socio']
}

export function resolveCatalogConfig(
  partnerCfg?: Record<string, unknown> | null,
): { baseUrl: string; apiKey: string; stagingBasicAuth: string } | null {
  const cfgBase =
    typeof partnerCfg?.ballx_catalog_api_base_url === 'string'
      ? partnerCfg.ballx_catalog_api_base_url
      : ''
  const cfgKey =
    typeof partnerCfg?.ballx_catalog_api_key === 'string'
      ? partnerCfg.ballx_catalog_api_key
      : ''

  const baseUrl = (
    cfgBase.trim() ||
    process.env.BALLX_CATALOG_API_BASE_URL?.trim() ||
    DEFAULT_BALLX_CATALOG_BASE_URL
  ).replace(/\/+$/, '')

  const apiKey = cfgKey.trim() || process.env.BALLX_CATALOG_API_KEY?.trim() || ''
  if (!apiKey) return null

  const stagingBasicAuth = process.env.BALLX_STAGING_BASIC_AUTH?.trim() ?? ''
  return { baseUrl, apiKey, stagingBasicAuth }
}

type FetchResult<T = Record<string, unknown>> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string }

async function catalogFetch<T = Record<string, unknown>>(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  method: 'GET' | 'POST',
  pathWithQuery: string,
  body?: unknown,
): Promise<FetchResult<T>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6_000)
  try {
    const headers: Record<string, string> = {
      'X-BALLX-Bot-Key': cfg.apiKey,
      Accept: 'application/json',
    }
    if (cfg.stagingBasicAuth) {
      headers.Authorization = `Basic ${Buffer.from(cfg.stagingBasicAuth).toString('base64')}`
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }

    const res = await fetch(`${cfg.baseUrl}${pathWithQuery}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      cache: 'no-store',
    })

    const json = (await res.json().catch(() => null)) as T | { error?: string } | null
    if (!res.ok) {
      const errMsg =
        json && typeof json === 'object' && 'error' in json && typeof json.error === 'string'
          ? json.error
          : `HTTP ${res.status}`
      return { ok: false, status: res.status, error: errMsg }
    }
    return { ok: true, data: (json ?? {}) as T }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Catalog API request failed',
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function getStoreInfo(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
) {
  return catalogFetch(cfg, 'GET', `/loja?loja=${encodeURIComponent(String(vendorId))}`)
}

export async function getClubSocio(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
) {
  return catalogFetch(cfg, 'GET', `/socio?loja=${encodeURIComponent(String(vendorId))}`)
}

export async function getCategories(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
) {
  return catalogFetch(cfg, 'GET', `/categorias?loja=${encodeURIComponent(String(vendorId))}`)
}

export async function searchProducts(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  busca: string,
) {
  const qs = `loja=${encodeURIComponent(String(vendorId))}&busca=${encodeURIComponent(busca)}`
  return catalogFetch(cfg, 'GET', `/produtos?${qs}`)
}

export async function getCategoryLink(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  categoriaId: number,
) {
  const qs = `loja=${encodeURIComponent(String(vendorId))}&categoria=${encodeURIComponent(String(categoriaId))}`
  return catalogFetch(cfg, 'GET', `/categoria-link?${qs}`)
}

/** NEVER cached — always returns live product options & stock map. */
export async function getProductOptions(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  produtoId: number,
) {
  const qs = `loja=${encodeURIComponent(String(vendorId))}&produto=${encodeURIComponent(String(produtoId))}`
  return catalogFetch(cfg, 'GET', `/produto-opcoes?${qs}`)
}

export async function createReadyCart(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  itens: BallxCartItemInput[],
) {
  return catalogFetch(
    cfg,
    'POST',
    `/carrinho?loja=${encodeURIComponent(String(vendorId))}`,
    { itens },
  )
}

/* BALLX Carrinho Bot 1.1.0 — Step-by-Step Conversational Cart Routes */
export async function cartAddItem(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  payload: { carrinho?: string; produto: number; qtd: number; opcoes?: Record<string, string> },
) {
  return catalogFetch(
    cfg,
    'POST',
    `/carrinho/adicionar?loja=${encodeURIComponent(String(vendorId))}`,
    {
      carrinho: payload.carrinho ?? '',
      produto: payload.produto,
      qtd: payload.qtd,
      ...(payload.opcoes && Object.keys(payload.opcoes).length > 0
        ? { opcoes: payload.opcoes }
        : {}),
    },
  )
}

export async function cartRemoveItem(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  payload: { carrinho: string; item: number },
) {
  return catalogFetch(
    cfg,
    'POST',
    `/carrinho/remover?loja=${encodeURIComponent(String(vendorId))}`,
    {
      carrinho: payload.carrinho,
      item: payload.item,
    },
  )
}

export async function cartView(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  carrinho: string,
) {
  const qs = `loja=${encodeURIComponent(String(vendorId))}&carrinho=${encodeURIComponent(carrinho)}`
  return catalogFetch(cfg, 'GET', `/carrinho/ver?${qs}`)
}

export async function cartFinalize(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  vendorId: number,
  carrinho: string,
) {
  return catalogFetch(
    cfg,
    'POST',
    `/carrinho/finalizar?loja=${encodeURIComponent(String(vendorId))}`,
    { carrinho },
  )
}

function extractCartCode(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const rec = data as Record<string, unknown>
  for (const key of ['carrinho', 'codigo', 'code']) {
    if (typeof rec[key] === 'string' && rec[key].trim()) {
      return rec[key].trim()
    }
  }
  return ''
}

function isCartNotFoundPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false
  const rec = payload as Record<string, unknown>
  if (rec.motivo === 'carrinho_nao_encontrado' || rec.error === 'carrinho_nao_encontrado' || rec.code === 'carrinho_nao_encontrado') {
    return true
  }
  if (rec.problema && typeof rec.problema === 'object') {
    const prob = rec.problema as Record<string, unknown>
    if (prob.motivo === 'carrinho_nao_encontrado') return true
  }
  if (rec.data && typeof rec.data === 'object') {
    return isCartNotFoundPayload(rec.data)
  }
  return false
}

const ALL_TOOL_DECLARATIONS: Record<
  BallxCatalogToolName,
  GeminiFunctionDeclaration
> = {
  ballx_get_store: {
    name: 'ballx_get_store',
    description: 'Obtém o nome e o link oficial da loja dentro da BALLX.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  ballx_get_socio: {
    name: 'ballx_get_socio',
    description:
      'Consulta se a loja/clube possui programa de Sócio Torcedor e retorna os planos (cartao_automatico, pix_link, avulso) e o link da página de sócio.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  ballx_get_categories: {
    name: 'ballx_get_categories',
    description:
      'Lista as categorias de produtos desta loja com quantidade de itens e links filtrados.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  ballx_search_products: {
    name: 'ballx_search_products',
    description:
      'Busca até 10 produtos nesta loja por palavra-chave, retornando preço, estoque, link do produto, link da busca e link da loja.',
    parameters: {
      type: 'OBJECT',
      properties: {
        busca: {
          type: 'STRING',
          description: 'Termo de busca do produto (ex.: "camisa azul", "chuteira", "boné").',
        },
      },
      required: ['busca'],
    },
  },
  ballx_get_category_link: {
    name: 'ballx_get_category_link',
    description:
      'Retorna o link filtrado de uma categoria específica dentro desta loja.',
    parameters: {
      type: 'OBJECT',
      properties: {
        categoria: {
          type: 'INTEGER',
          description: 'ID numérico da categoria retornado por ballx_get_categories.',
        },
      },
      required: ['categoria'],
    },
  },
  ballx_get_product_options: {
    name: 'ballx_get_product_options',
    description:
      'Consulta em tempo real (sem cache) as opções obrigatórias (ex.: cores, tamanho) e o estoque disponível de um produto. SEMPRE chame antes de adicionar ao carrinho.',
    parameters: {
      type: 'OBJECT',
      properties: {
        produto: {
          type: 'INTEGER',
          description: 'ID numérico do produto.',
        },
      },
      required: ['produto'],
    },
  },
  ballx_cart_add: {
    name: 'ballx_cart_add',
    description:
      'Adiciona um item ao carrinho passo a passo da conversa (o código do carrinho é gerenciado automaticamente). Mesmo produto + cor + tamanho são somados. Retorna a lista numerada e o total atual.',
    parameters: {
      type: 'OBJECT',
      properties: {
        produto: { type: 'INTEGER', description: 'ID numérico do produto.' },
        qtd: { type: 'INTEGER', description: 'Quantidade desejada (mínimo 1).' },
        opcoes: {
          type: 'OBJECT',
          description: 'Opções obrigatórias escolhidas (ex.: {"cores": "Branco", "tamanho": "M"}).',
        },
      },
      required: ['produto', 'qtd'],
    },
  },
  ballx_cart_remove: {
    name: 'ballx_cart_remove',
    description:
      'Remove um item do carrinho passo a passo pelo número dele na lista (1, 2, 3...).',
    parameters: {
      type: 'OBJECT',
      properties: {
        item: { type: 'INTEGER', description: 'Número do item exibido na lista do carrinho.' },
      },
      required: ['item'],
    },
  },
  ballx_cart_view: {
    name: 'ballx_cart_view',
    description:
      'Mostra os itens numerados do carrinho atual, o valor de cada item e o total sem frete.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  ballx_cart_finalize: {
    name: 'ballx_cart_finalize',
    description:
      'Finaliza o carrinho passo a passo quando o cliente disser que quer fechar/pagar. Gera o link único de checkout (48h, uso único), lista o que entrou e possíveis problemas de estoque, e encerra o código do carrinho.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  ballx_create_cart: {
    name: 'ballx_create_cart',
    description:
      'Alternativa de disparo único: cria um link único de carrinho pronto com vários itens de uma só vez (válido por 48 horas; substitui itens anteriores no carrinho do cliente).',
    parameters: {
      type: 'OBJECT',
      properties: {
        itens: {
          type: 'ARRAY',
          description: 'Lista de itens para adicionar ao carrinho.',
          items: {
            type: 'OBJECT',
            properties: {
              produto: { type: 'INTEGER', description: 'ID numérico do produto.' },
              qtd: { type: 'INTEGER', description: 'Quantidade desejada (mínimo 1).' },
              opcoes: {
                type: 'OBJECT',
                description: 'Opções selecionadas do produto (ex.: {"cores": "Azul", "tamanho": "M"}).',
              },
            },
            required: ['produto', 'qtd'],
          },
        },
      },
      required: ['itens'],
    },
  },
}

export function buildBallxCatalogToolDeclarations(
  plan: string | null | undefined,
): GeminiFunctionDeclaration[] {
  return getAllowedCatalogTools(plan).map((name) => ALL_TOOL_DECLARATIONS[name])
}

function parseOpcoes(raw: unknown): Record<string, string> {
  const opcoes: Record<string, string> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v !== null && v !== undefined && String(v).trim()) {
        opcoes[k] = String(v).trim()
      }
    }
  }
  return opcoes
}

export async function executeBallxCatalogTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: {
    cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string }
    vendorId: number
    plan: string | null | undefined
    cartSession?: CartSessionContext
  },
): Promise<Record<string, unknown>> {
  const allowed = getAllowedCatalogTools(ctx.plan)
  if (!allowed.includes(toolName as BallxCatalogToolName)) {
    return {
      ok: false,
      error: 'tool_not_allowed_for_plan',
      message:
        'Esta função de catálogo/carrinho está disponível apenas no plano Business.',
    }
  }

  switch (toolName as BallxCatalogToolName) {
    case 'ballx_get_store':
      return (await getStoreInfo(ctx.cfg, ctx.vendorId)) as unknown as Record<string, unknown>
    case 'ballx_get_socio':
      return (await getClubSocio(ctx.cfg, ctx.vendorId)) as unknown as Record<string, unknown>
    case 'ballx_get_categories':
      return (await getCategories(ctx.cfg, ctx.vendorId)) as unknown as Record<string, unknown>
    case 'ballx_search_products': {
      const busca = typeof rawArgs.busca === 'string' ? rawArgs.busca.trim() : ''
      if (!busca) return { ok: false, error: 'missing_busca' }
      return (await searchProducts(ctx.cfg, ctx.vendorId, busca)) as unknown as Record<string, unknown>
    }
    case 'ballx_get_category_link': {
      const catId = Number(rawArgs.categoria)
      if (!Number.isFinite(catId) || catId <= 0) return { ok: false, error: 'invalid_categoria' }
      return (await getCategoryLink(ctx.cfg, ctx.vendorId, Math.floor(catId))) as unknown as Record<string, unknown>
    }
    case 'ballx_get_product_options': {
      const prodId = Number(rawArgs.produto)
      if (!Number.isFinite(prodId) || prodId <= 0) return { ok: false, error: 'invalid_produto' }
      return (await getProductOptions(ctx.cfg, ctx.vendorId, Math.floor(prodId))) as unknown as Record<string, unknown>
    }
    case 'ballx_cart_add': {
      const produto = Math.floor(Number(rawArgs.produto))
      const qtd = Math.max(1, Math.floor(Number(rawArgs.qtd ?? 1)))
      if (!Number.isFinite(produto) || produto <= 0) return { ok: false, error: 'invalid_produto' }
      const opcoes = parseOpcoes(rawArgs.opcoes)

      let cartCode = ''
      if (ctx.cartSession) {
        cartCode = await getActiveCartCode(
          ctx.cartSession.db,
          ctx.cartSession.accountId,
          ctx.cartSession.sessionKey,
          ctx.vendorId,
        )
      }

      let res = await cartAddItem(ctx.cfg, ctx.vendorId, {
        carrinho: cartCode,
        produto,
        qtd,
        opcoes,
      })

      // Auto-recover transparently when a stored cart code expired (>48h)
      if (cartCode && isCartNotFoundPayload(res)) {
        if (ctx.cartSession) {
          await clearActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
          )
        }
        res = await cartAddItem(ctx.cfg, ctx.vendorId, {
          carrinho: '',
          produto,
          qtd,
          opcoes,
        })
      }

      if (res.ok && ctx.cartSession) {
        const returnedCode = extractCartCode(res.data)
        if (returnedCode) {
          await saveActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
            returnedCode,
          )
        }
      }
      return res as unknown as Record<string, unknown>
    }
    case 'ballx_cart_remove': {
      const item = Math.floor(Number(rawArgs.item))
      if (!Number.isFinite(item) || item <= 0) return { ok: false, error: 'item_nao_encontrado' }
      const cartCode = ctx.cartSession
        ? await getActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
          )
        : ''
      if (!cartCode) return { ok: false, motivo: 'carrinho_vazio' }
      const res = await cartRemoveItem(ctx.cfg, ctx.vendorId, { carrinho: cartCode, item })
      if (isCartNotFoundPayload(res) && ctx.cartSession) {
        await clearActiveCartCode(
          ctx.cartSession.db,
          ctx.cartSession.accountId,
          ctx.cartSession.sessionKey,
          ctx.vendorId,
        )
      }
      return res as unknown as Record<string, unknown>
    }
    case 'ballx_cart_view': {
      const cartCode = ctx.cartSession
        ? await getActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
          )
        : ''
      if (!cartCode) return { ok: false, motivo: 'carrinho_vazio' }
      const res = await cartView(ctx.cfg, ctx.vendorId, cartCode)
      if (isCartNotFoundPayload(res) && ctx.cartSession) {
        await clearActiveCartCode(
          ctx.cartSession.db,
          ctx.cartSession.accountId,
          ctx.cartSession.sessionKey,
          ctx.vendorId,
        )
      }
      return res as unknown as Record<string, unknown>
    }
    case 'ballx_cart_finalize': {
      const cartCode = ctx.cartSession
        ? await getActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
          )
        : ''
      if (!cartCode) return { ok: false, motivo: 'carrinho_vazio' }
      const res = await cartFinalize(ctx.cfg, ctx.vendorId, cartCode)
      if (ctx.cartSession) {
        const dataOk =
          res.ok &&
          res.data &&
          typeof res.data === 'object' &&
          (res.data as Record<string, unknown>).ok !== false
        if (dataOk || isCartNotFoundPayload(res)) {
          await clearActiveCartCode(
            ctx.cartSession.db,
            ctx.cartSession.accountId,
            ctx.cartSession.sessionKey,
            ctx.vendorId,
          )
        }
      }
      return res as unknown as Record<string, unknown>
    }
    case 'ballx_create_cart': {
      const rawItems = Array.isArray(rawArgs.itens) ? rawArgs.itens : []
      const itens: BallxCartItemInput[] = rawItems
        .map((entry): BallxCartItemInput | null => {
          if (!entry || typeof entry !== 'object') return null
          const rec = entry as Record<string, unknown>
          const produto = Math.floor(Number(rec.produto))
          const qtd = Math.max(1, Math.floor(Number(rec.qtd ?? 1)))
          if (!Number.isFinite(produto) || produto <= 0) return null
          const opcoes = parseOpcoes(rec.opcoes)
          return Object.keys(opcoes).length > 0 ? { produto, qtd, opcoes } : { produto, qtd }
        })
        .filter((x): x is BallxCartItemInput => x !== null)

      if (itens.length === 0) return { ok: false, error: 'empty_items' }
      return (await createReadyCart(ctx.cfg, ctx.vendorId, itens)) as unknown as Record<string, unknown>
    }
  }
}

export function createBallxCatalogToolRuntime(ctx: {
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string }
  vendorId: number
  plan: string | null | undefined
  cartSession?: CartSessionContext
}): GeminiToolRuntime {
  return {
    declarations: buildBallxCatalogToolDeclarations(ctx.plan),
    maxHops: 4,
    execute: (name, args) => executeBallxCatalogTool(name, args, ctx),
  }
}

export function buildBallxSalesSystemInstruction(
  plan: string | null | undefined,
): string {
  if (!isBusinessCatalogPlan(plan)) {
    return [
      '### Ferramentas da Loja BALLX (Plano Pro / Fundador)',
      '- Você pode consultar o link da loja (`ballx_get_store`) e o programa de Sócio Torcedor (`ballx_get_socio`).',
      '- Se o cliente perguntar sobre produtos, estoque ou quiser comprar algo, envie educadamente o link da loja retornado por `ballx_get_store` para ele ver o catálogo atualizado e finalizar a compra.',
      '- Nunca invente preços, links ou estoque.',
    ].join('\n')
  }

  return [
    '### Sistema de Vendas BALLX (Plano Business — Carrinho Passo a Passo)',
    '- Use SEMPRE as ferramentas disponíveis para buscar produtos, categorias, opções/estoque e montar o carrinho item por item. NUNCA invente nomes de produtos, preços, estoque ou links.',
    '- Formate valores sempre em reais (ex.: R$ 109,90).',
    '- Fluxo de compra recomendado (como um vendedor de loja):',
    '  1. Quando o cliente perguntar por um item, chame `ballx_search_products` e mostre as opções com preço, disponibilidade e link.',
    '  2. Antes de adicionar qualquer item, SEMPRE chame `ballx_get_product_options` para conferir opções marcadas como `obrigatorio` (cores, tamanho) e o estoque em tempo real.',
    '  3. Quando o cliente confirmar o produto e as opções, chame `ballx_cart_add` (o código do carrinho é salvo automaticamente). Mostre a lista numerada e o total parcial e pergunte se ele quer adicionar mais alguma coisa ou fechar o pedido.',
    '  4. Se o cliente quiser ver ou tirar um item, chame `ballx_cart_view` ou `ballx_cart_remove` com o número do item.',
    '  5. Quando o cliente disser que quer finalizar/pagar, chame `ballx_cart_finalize` e envie o `link` único de checkout avisando que ele vale por 48 horas e substitui itens que já estavam no carrinho.',
    '- Tratamento obrigatório dos códigos `motivo` retornados pelas rotas de carrinho:',
    '  - `estoque_insuficiente`: informe a quantidade em `tem` e pergunte se o cliente quer essa quantidade para o `escolhido`.',
    '  - `sem_estoque`: avise que o `escolhido` esgotou e sugira outra cor/tamanho (usando `ballx_get_product_options`).',
    '  - `opcao_invalida`: avise que não temos `pedido` para `opcao` e liste `valores`.',
    '  - `falta_opcao`: pergunte qual `opcao` o cliente prefere listando `valores`.',
    '  - `produto_indisponivel` / `produto_inexistente` / `produto_de_outra_loja`: avise educadamente que este item não está disponível nesta loja e busque opções similares.',
    '  - `produto_variavel_nao_suportado`: envie o link direto da página do produto.',
    '  - `nenhum_item_disponivel`: explique os problemas e envie o link do produto ou da loja.',
    '  - `carrinho_nao_encontrado`: avise que o carrinho expirou e comece um novo carrinho adicionando o item novamente.',
    '  - `carrinho_vazio`: avise que ainda não há itens no carrinho e ofereça buscar um produto.',
    '  - `item_nao_encontrado`: mostre a lista atual com `ballx_cart_view` e pergunte qual número deseja remover.',
    '  - `carrinho_cheio`: avise que o limite é de 10 itens por pedido e ofereça finalizar o carrinho atual.',
  ].join('\n')
}
