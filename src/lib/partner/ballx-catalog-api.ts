import type {
  GeminiFunctionDeclaration,
  GeminiToolRuntime,
} from '@/lib/ai/types'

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

async function catalogFetch<T = unknown>(
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string },
  method: 'GET' | 'POST',
  pathWithQuery: string,
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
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

/**
 * NEVER cached — always returns live product options & stock map.
 */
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

const ALL_TOOL_DECLARATIONS: Record<
  BallxCatalogToolName,
  GeminiFunctionDeclaration
> = {
  ballx_get_store: {
    name: 'ballx_get_store',
    description:
      'Obtém o nome e o link oficial da loja dentro da BALLX.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  ballx_get_socio: {
    name: 'ballx_get_socio',
    description:
      'Consulta se a loja/clube possui programa de Sócio Torcedor e retorna os planos (cartao_automatico, pix_link, avulso) e o link da página de sócio.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  ballx_get_categories: {
    name: 'ballx_get_categories',
    description:
      'Lista as categorias de produtos desta loja com quantidade de itens e links filtrados.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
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
      'Consulta em tempo real (sem cache) as opções obrigatórias (ex.: cores, tamanho) e o estoque disponível de um produto. SEMPRE chame antes de criar o carrinho.',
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
  ballx_create_cart: {
    name: 'ballx_create_cart',
    description:
      'Cria um link único de carrinho pronto para checkout (válido por 48 horas; substitui itens anteriores no carrinho do cliente).',
    parameters: {
      type: 'OBJECT',
      properties: {
        itens: {
          type: 'ARRAY',
          description: 'Lista de itens para adicionar ao carrinho.',
          items: {
            type: 'OBJECT',
            properties: {
              produto: {
                type: 'INTEGER',
                description: 'ID numérico do produto.',
              },
              qtd: {
                type: 'INTEGER',
                description: 'Quantidade desejada (mínimo 1).',
              },
              opcoes: {
                type: 'OBJECT',
                description:
                  'Opções selecionadas do produto (ex.: {"cores": "Azul", "tamanho": "M"}).',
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

export async function executeBallxCatalogTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: {
    cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string }
    vendorId: number
    plan: string | null | undefined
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
      if (!busca) {
        return { ok: false, error: 'missing_busca' }
      }
      return (await searchProducts(ctx.cfg, ctx.vendorId, busca)) as unknown as Record<string, unknown>
    }
    case 'ballx_get_category_link': {
      const catId = Number(rawArgs.categoria)
      if (!Number.isFinite(catId) || catId <= 0) {
        return { ok: false, error: 'invalid_categoria' }
      }
      return (await getCategoryLink(ctx.cfg, ctx.vendorId, Math.floor(catId))) as unknown as Record<string, unknown>
    }
    case 'ballx_get_product_options': {
      const prodId = Number(rawArgs.produto)
      if (!Number.isFinite(prodId) || prodId <= 0) {
        return { ok: false, error: 'invalid_produto' }
      }
      return (await getProductOptions(ctx.cfg, ctx.vendorId, Math.floor(prodId))) as unknown as Record<string, unknown>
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
          const opcoes: Record<string, string> = {}
          if (rec.opcoes && typeof rec.opcoes === 'object' && !Array.isArray(rec.opcoes)) {
            for (const [k, v] of Object.entries(rec.opcoes as Record<string, unknown>)) {
              if (v !== null && v !== undefined && String(v).trim()) {
                opcoes[k] = String(v).trim()
              }
            }
          }
          return Object.keys(opcoes).length > 0
            ? { produto, qtd, opcoes }
            : { produto, qtd }
        })
        .filter((x): x is BallxCartItemInput => x !== null)

      if (itens.length === 0) {
        return { ok: false, error: 'empty_items' }
      }
      return (await createReadyCart(ctx.cfg, ctx.vendorId, itens)) as unknown as Record<string, unknown>
    }
  }
}

export function createBallxCatalogToolRuntime(ctx: {
  cfg: { baseUrl: string; apiKey: string; stagingBasicAuth?: string }
  vendorId: number
  plan: string | null | undefined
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
    '### Sistema de Vendas BALLX (Plano Business — Consulta ao Vivo)',
    '- Use SEMPRE as ferramentas disponíveis para buscar produtos, categorias, opções/estoque e montar o carrinho pronto. NUNCA invente nomes de produtos, preços, estoque ou links.',
    '- Formate valores sempre em reais (ex.: R$ 149,90).',
    '- Fluxo de compra obrigatório:',
    '  1. Quando o cliente perguntar por um item, chame `ballx_search_products` e responda com nome, preço, disponibilidade e link do produto.',
    '  2. Antes de chamar `ballx_create_cart`, SEMPRE chame `ballx_get_product_options` para conferir opções obrigatórias (cores, tamanho) e o estoque em tempo real.',
    '  3. Se faltar alguma opção obrigatória, pergunte ao cliente qual ele prefere usando as opções válidas.',
    '  4. Quando o item e as opções estiverem confirmados, chame `ballx_create_cart` e envie o link pronto de checkout avisando que o link vale por 48 horas e substitui itens que já estavam no carrinho.',
    '- Tratamento obrigatório dos códigos `motivo` retornados por `ballx_create_cart`:',
    '  - `estoque_insuficiente`: informe a quantidade `disponivel` e pergunte se o cliente quer ajustar.',
    '  - `sem_estoque`: avise que está esgotado e sugira outra cor/tamanho ou produto parecido.',
    '  - `opcao_invalida` / `falta_opcao`: liste as opções válidas (`opcoes_validas`) e peça para o cliente escolher.',
    '  - `produto_indisponivel` / `produto_inexistente` / `produto_de_outra_loja`: diga que não encontrou este item nesta loja e busque opções similares.',
    '  - `produto_variavel_nao_suportado`: envie o link direto da página do produto para o cliente escolher no site.',
    '  - `nenhum_item_disponivel`: avise que nenhum item pôde ser adicionado agora e envie o link da loja/catálogo.',
  ].join('\n')
}
