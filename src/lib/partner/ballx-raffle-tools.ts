import type {
  GeminiFunctionDeclaration,
  GeminiToolRuntime,
} from '@/lib/ai/types'
import { decrypt } from '@/lib/whatsapp/encryption'
import { DEFAULT_BALLX_CATALOG_BASE_URL } from './ballx-catalog-api'
import type { BallxToolHttpConfig } from './ballx-partner-tools'

export interface BallxRaffleToolContext {
  cfg: BallxToolHttpConfig
  /** Store vendor ID (e.g. 87), or 'todas' when using platform key. */
  defaultLoja: string
  /** True when the configured key is the BALLX platform key (permits `loja=todas`). */
  isPlatformKey: boolean
  onToolCall?: (info: {
    toolName: string
    args: Record<string, unknown>
    ok: boolean
    status?: number
  }) => void
}

export interface PendingRaffleNotice {
  aviso: number
  rifa?: number
  nome?: string
  ganhou?: boolean
  situacao?: 'encaminhando' | 'perguntar_recebimento' | 'nao_ganhou' | string
  dias?: number
  premios?: unknown[]
  texto: string
}

async function raffleFetch(
  cfg: BallxToolHttpConfig,
  method: 'GET' | 'POST',
  pathWithQuery: string,
  body?: unknown,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8_000)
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

    const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}${pathWithQuery}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      cache: 'no-store',
    })

    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (!res.ok) {
      const errMsg =
        json && typeof json.error === 'string' ? json.error : `HTTP ${res.status}`
      return { ok: false, status: res.status, error: errMsg }
    }
    return { ok: true, data: json ?? {} }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Raffle API request failed',
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Resolve the right BALLX Raffle API config.
 * Official BALLX workspace (`isInternalBallx`) prefers the encrypted platform
 * bot key (`ballx_platform_bot_key_enc`) or `BALLX_PLATFORM_BOT_KEY` env var,
 * enabling `loja=todas`. Regular merchants always use their store key.
 */
export function resolveRaffleConfig(
  partnerCfg: Record<string, unknown> | null | undefined,
  opts: { isInternalBallx: boolean; fallbackStoreKey?: string | null },
): { cfg: BallxToolHttpConfig; isPlatformKey: boolean } | null {
  const cfgBase =
    typeof partnerCfg?.ballx_catalog_api_base_url === 'string'
      ? partnerCfg.ballx_catalog_api_base_url.trim()
      : ''
  const baseUrl = (
    cfgBase ||
    process.env.BALLX_CATALOG_API_BASE_URL?.trim() ||
    DEFAULT_BALLX_CATALOG_BASE_URL
  ).replace(/\/+$/, '')
  const stagingBasicAuth = process.env.BALLX_STAGING_BASIC_AUTH?.trim() ?? ''

  if (opts.isInternalBallx) {
    let platformKey = ''
    if (
      typeof partnerCfg?.ballx_platform_bot_key_enc === 'string' &&
      partnerCfg.ballx_platform_bot_key_enc.trim()
    ) {
      try {
        platformKey = decrypt(partnerCfg.ballx_platform_bot_key_enc.trim())
      } catch {
        console.warn('[ballx-raffle] failed to decrypt ballx_platform_bot_key_enc')
      }
    }
    if (!platformKey) {
      platformKey = process.env.BALLX_PLATFORM_BOT_KEY?.trim() || ''
    }
    if (platformKey) {
      return {
        cfg: { baseUrl, apiKey: platformKey, stagingBasicAuth },
        isPlatformKey: true,
      }
    }
  }

  const storeKey =
    (typeof opts.fallbackStoreKey === 'string' && opts.fallbackStoreKey.trim()) ||
    (typeof partnerCfg?.ballx_catalog_api_key === 'string' &&
      partnerCfg.ballx_catalog_api_key.trim()) ||
    process.env.BALLX_CATALOG_API_KEY?.trim() ||
    ''

  if (!storeKey) return null
  return {
    cfg: { baseUrl, apiKey: storeKey, stagingBasicAuth },
    isPlatformKey: false,
  }
}

export const BALLX_RAFFLE_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'ballx_list_raffles',
    description:
      'List open BALLX raffles that are still selling numbers (GET /rifas). Cashback is returned in BALLX TOKENS via cashback_txt.',
    parameters: {
      type: 'OBJECT',
      properties: {
        loja: {
          type: 'STRING',
          description:
            'Optional numeric store vendor ID. On the official BALLX assistant, pass "todas" to list all stores.',
        },
      },
    },
  },
  {
    name: 'ballx_get_raffle_detail',
    description:
      'Fetch full details, description, official rules, and organizer notice for a specific raffle (GET /rifa).',
    parameters: {
      type: 'OBJECT',
      properties: {
        rifa: { type: 'NUMBER', description: 'Raffle ID.' },
        loja: { type: 'STRING', description: 'Optional numeric store vendor ID.' },
      },
      required: ['rifa'],
    },
  },
  {
    name: 'ballx_buy_raffle_link',
    description:
      'Generate the official checkout link for purchasing raffle numbers (POST /rifa/comprar). Never construct raffle checkout URLs manually.',
    parameters: {
      type: 'OBJECT',
      properties: {
        rifa: { type: 'NUMBER', description: 'Raffle ID.' },
        qtd: { type: 'NUMBER', description: 'Quantity of numbers requested.' },
        loja: { type: 'STRING', description: 'Optional numeric store vendor ID.' },
      },
      required: ['rifa', 'qtd'],
    },
  },
  {
    name: 'ballx_get_raffle_result',
    description:
      'Fetch revealed raffle draw results (GET /rifa/resultado). Respects reveal animations and winner privacy.',
    parameters: {
      type: 'OBJECT',
      properties: {
        rifa: { type: 'NUMBER', description: 'Raffle ID.' },
        loja: { type: 'STRING', description: 'Optional numeric store vendor ID.' },
      },
      required: ['rifa'],
    },
  },
]

function resolveEffectiveLoja(
  rawLoja: unknown,
  ctx: BallxRaffleToolContext,
): string {
  const candidate =
    rawLoja !== undefined && String(rawLoja).trim()
      ? String(rawLoja).trim()
      : ctx.defaultLoja
  if (candidate === 'todas' && !ctx.isPlatformKey) {
    return ctx.defaultLoja
  }
  return candidate
}

export async function executeBallxRaffleTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: BallxRaffleToolContext,
): Promise<Record<string, unknown>> {
  const loja = resolveEffectiveLoja(rawArgs.loja, ctx)
  let result: { ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }

  switch (name) {
    case 'ballx_list_raffles': {
      result = await raffleFetch(
        ctx.cfg,
        'GET',
        `/rifas?loja=${encodeURIComponent(loja)}`,
      )
      break
    }
    case 'ballx_get_raffle_detail': {
      const rifa = Math.floor(Number(rawArgs.rifa))
      if (!Number.isFinite(rifa) || rifa <= 0) {
        return { ok: false, error: 'Valid rifa ID is required.' }
      }
      result = await raffleFetch(
        ctx.cfg,
        'GET',
        `/rifa?loja=${encodeURIComponent(loja)}&rifa=${encodeURIComponent(String(rifa))}`,
      )
      break
    }
    case 'ballx_buy_raffle_link': {
      const rifa = Math.floor(Number(rawArgs.rifa))
      const qtd = Math.max(1, Math.floor(Number(rawArgs.qtd ?? 1)))
      if (!Number.isFinite(rifa) || rifa <= 0) {
        return { ok: false, error: 'Valid rifa ID is required.' }
      }
      result = await raffleFetch(
        ctx.cfg,
        'POST',
        `/rifa/comprar?loja=${encodeURIComponent(loja)}`,
        { rifa, qtd },
      )
      break
    }
    case 'ballx_get_raffle_result': {
      const rifa = Math.floor(Number(rawArgs.rifa))
      if (!Number.isFinite(rifa) || rifa <= 0) {
        return { ok: false, error: 'Valid rifa ID is required.' }
      }
      result = await raffleFetch(
        ctx.cfg,
        'GET',
        `/rifa/resultado?loja=${encodeURIComponent(loja)}&rifa=${encodeURIComponent(String(rifa))}`,
      )
      break
    }
    default:
      return { ok: false, error: `Unknown raffle tool: ${name}` }
  }

  ctx.onToolCall?.({
    toolName: name,
    args: { ...rawArgs, loja },
    ok: result.ok,
    status: result.ok ? 200 : result.status,
  })

  return result as unknown as Record<string, unknown>
}

export async function fetchPendingRaffleNotices(
  cfg: BallxToolHttpConfig,
  loja: string,
  telefone: string,
): Promise<PendingRaffleNotice[]> {
  const cleanPhone = telefone.replace(/\D+/g, '')
  if (cleanPhone.length < 8) return []
  const res = await raffleFetch(
    cfg,
    'GET',
    `/rifa/avisos?loja=${encodeURIComponent(loja)}&telefone=${encodeURIComponent(cleanPhone)}`,
  )
  if (!res.ok) return []
  const avisos = Array.isArray(res.data.avisos) ? res.data.avisos : []
  return avisos.filter(
    (item): item is PendingRaffleNotice =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as PendingRaffleNotice).aviso === 'number' &&
      typeof (item as PendingRaffleNotice).texto === 'string' &&
      (item as PendingRaffleNotice).texto.trim().length > 0,
  )
}

export async function markRaffleNoticesSeen(
  cfg: BallxToolHttpConfig,
  loja: string,
  telefone: string,
  avisoIds: number[],
): Promise<boolean> {
  const cleanPhone = telefone.replace(/\D+/g, '')
  if (cleanPhone.length < 8 || avisoIds.length === 0) return false
  const res = await raffleFetch(
    cfg,
    'POST',
    `/rifa/avisos/visto?loja=${encodeURIComponent(loja)}`,
    { telefone: cleanPhone, avisos: avisoIds },
  )
  return res.ok
}

export function createBallxRaffleToolRuntime(
  ctx: BallxRaffleToolContext,
): GeminiToolRuntime {
  return {
    declarations: BALLX_RAFFLE_TOOL_DECLARATIONS,
    maxHops: 6,
    execute: (name, args) => executeBallxRaffleTool(name, args, ctx),
  }
}

export function buildBallxRaffleSystemInstruction(): string {
  return [
    '### Regras Oficiais de Rifas BALLX (BALLX Rifa 2.7.2)',
    '- NUNCA invente rifas, preços, datas, prêmios ou links. Use exclusivamente as ferramentas `ballx_list_raffles`, `ballx_get_raffle_detail`, `ballx_buy_raffle_link` e `ballx_get_raffle_result`.',
    '- Para vender números, chame `ballx_buy_raffle_link` e envie exatamente o `link` retornado. Nunca monte URLs manualmente.',
    '- Nunca prometa números de bilhetes antes da confirmação do pagamento; eles são gerados apenas após o pagamento.',
    '- Cashback de rifa é em **TOKENS BALLX** (não em reais). Use sempre `cashback_txt` exatamente como retornado.',
    '- Para resultados, use SEMPRE `ballx_get_raffle_result` (respeita a animação de revelação e privacidade do ganhador).',
    '- Se o cliente responder a um aviso de `perguntar_recebimento` dizendo que NÃO recebeu o prêmio, transfira imediatamente para um atendente humano usando `[[HANDOFF]]`.',
  ].join('\n')
}
