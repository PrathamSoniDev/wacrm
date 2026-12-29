import type {
  GeminiFunctionDeclaration,
  GeminiToolRuntime,
} from '@/lib/ai/types'

export interface BallxToolHttpConfig {
  baseUrl: string
  apiKey: string
  stagingBasicAuth?: string
}

export interface BallxPartnerToolContext {
  cfg: BallxToolHttpConfig
  defaultPartnerId?: number | null
  onToolCall?: (info: {
    toolName: string
    args: Record<string, unknown>
    ok: boolean
    status?: number
  }) => void
}

async function partnerToolFetch(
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
      error: err instanceof Error ? err.message : 'Partner tool request failed',
    }
  } finally {
    clearTimeout(timer)
  }
}

export const BALLX_PARTNER_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'ballx_list_partner_tools',
    description:
      'List all dynamic tools/actions available for a BALLX partner (scheduling, reservations, tow truck, quotes, etc.), including each tool description and required parameters.',
    parameters: {
      type: 'OBJECT',
      properties: {
        parceiro: {
          type: 'STRING',
          description: 'Optional partner ID. Omit to use the default active partner.',
        },
      },
    },
  },
  {
    name: 'ballx_run_partner_tool',
    description:
      'Execute a dynamic partner tool action previously discovered via ballx_list_partner_tools. Pass required fields inside dados (including lat/lng when the customer sends a WhatsApp location pin).',
    parameters: {
      type: 'OBJECT',
      properties: {
        parceiro: {
          type: 'STRING',
          description: 'Optional partner ID.',
        },
        ferramenta: {
          type: 'STRING',
          description: 'Tool identifier returned by ballx_list_partner_tools.',
        },
        acao: {
          type: 'STRING',
          description: 'Action name returned by ballx_list_partner_tools.',
        },
        dados: {
          type: 'OBJECT',
          description:
            'Key-value payload matching the tool expected fields (e.g. lat, lng, cep, data, horario, observacoes).',
        },
      },
      required: ['ferramenta', 'acao'],
    },
  },
  {
    name: 'ballx_find_nearby_partners',
    description:
      'Find nearest BALLX partners/service providers using either a Brazilian CEP or latitude/longitude coordinates from a WhatsApp location pin.',
    parameters: {
      type: 'OBJECT',
      properties: {
        cep: {
          type: 'STRING',
          description: 'Brazilian postal code (CEP), digits only or formatted.',
        },
        lat: {
          type: 'NUMBER',
          description: 'Latitude from WhatsApp location pin.',
        },
        lng: {
          type: 'NUMBER',
          description: 'Longitude from WhatsApp location pin.',
        },
        categoria: {
          type: 'STRING',
          description: 'Optional category or service filter.',
        },
        servico: {
          type: 'STRING',
          description: 'Optional specific service name (e.g. guincho, oficina).',
        },
        raio: {
          type: 'NUMBER',
          description: 'Optional search radius in km.',
        },
      },
    },
  },
]

export async function executeBallxPartnerTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: BallxPartnerToolContext,
): Promise<Record<string, unknown>> {
  let result: { ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }

  switch (name) {
    case 'ballx_list_partner_tools': {
      const parceiroRaw =
        rawArgs.parceiro !== undefined && String(rawArgs.parceiro).trim()
          ? String(rawArgs.parceiro).trim()
          : ctx.defaultPartnerId
            ? String(ctx.defaultPartnerId)
            : ''
      const query = parceiroRaw
        ? `?parceiro=${encodeURIComponent(parceiroRaw)}`
        : ''
      result = await partnerToolFetch(ctx.cfg, 'GET', `/ferramentas${query}`)
      break
    }
    case 'ballx_run_partner_tool': {
      const ferramenta =
        typeof rawArgs.ferramenta === 'string' ? rawArgs.ferramenta.trim() : ''
      const acao = typeof rawArgs.acao === 'string' ? rawArgs.acao.trim() : ''
      if (!ferramenta || !acao) {
        return { ok: false, error: 'ferramenta and acao are required.' }
      }
      const parceiroRaw =
        rawArgs.parceiro !== undefined && String(rawArgs.parceiro).trim()
          ? String(rawArgs.parceiro).trim()
          : ctx.defaultPartnerId
            ? String(ctx.defaultPartnerId)
            : ''
      const dados =
        rawArgs.dados &&
        typeof rawArgs.dados === 'object' &&
        !Array.isArray(rawArgs.dados)
          ? (rawArgs.dados as Record<string, unknown>)
          : {}
      const payload: Record<string, unknown> = {
        ferramenta,
        acao,
        dados,
        ...(parceiroRaw ? { parceiro: parceiroRaw } : {}),
      }
      result = await partnerToolFetch(ctx.cfg, 'POST', '/ferramenta/acao', payload)
      break
    }
    case 'ballx_find_nearby_partners': {
      const params = new URLSearchParams()
      if (typeof rawArgs.cep === 'string' && rawArgs.cep.trim()) {
        params.set('cep', rawArgs.cep.replace(/\D+/g, ''))
      }
      if (typeof rawArgs.lat === 'number' && Number.isFinite(rawArgs.lat)) {
        params.set('lat', String(rawArgs.lat))
      }
      if (typeof rawArgs.lng === 'number' && Number.isFinite(rawArgs.lng)) {
        params.set('lng', String(rawArgs.lng))
      }
      if (typeof rawArgs.categoria === 'string' && rawArgs.categoria.trim()) {
        params.set('categoria', rawArgs.categoria.trim())
      }
      if (typeof rawArgs.servico === 'string' && rawArgs.servico.trim()) {
        params.set('servico', rawArgs.servico.trim())
      }
      if (typeof rawArgs.raio === 'number' && Number.isFinite(rawArgs.raio) && rawArgs.raio > 0) {
        params.set('raio', String(rawArgs.raio))
      }
      if (!params.get('cep') && !(params.get('lat') && params.get('lng'))) {
        return {
          ok: false,
          error: 'Provide either cep or both lat and lng coordinates.',
        }
      }
      result = await partnerToolFetch(
        ctx.cfg,
        'GET',
        `/parceiros/perto?${params.toString()}`,
      )
      break
    }
    default:
      return { ok: false, error: `Unknown partner tool: ${name}` }
  }

  ctx.onToolCall?.({
    toolName: name,
    args: rawArgs,
    ok: result.ok,
    status: result.ok ? 200 : result.status,
  })

  return result as unknown as Record<string, unknown>
}

export function createBallxPartnerToolsRuntime(
  ctx: BallxPartnerToolContext,
): GeminiToolRuntime {
  return {
    declarations: BALLX_PARTNER_TOOL_DECLARATIONS,
    maxHops: 6,
    execute: (name, args) => executeBallxPartnerTool(name, args, ctx),
  }
}

export function buildBallxPartnerToolsInstruction(): string {
  return [
    '### Ferramentas Dinâmicas de Parceiros & Localização',
    '- Quando o cliente enviar um pino de localização no WhatsApp (`[WhatsApp Location Pin: ... lat,lng]`), extraia `lat` e `lng` diretamente dessas coordenadas e use `ballx_find_nearby_partners` (ou passe `lat`/`lng` em `ballx_run_partner_tool`).',
    '- Se o cliente informar um CEP, use `ballx_find_nearby_partners` com `cep`.',
    '- Antes de executar qualquer serviço dinâmico (guincho, agendamento, reserva, orçamento), chame `ballx_list_partner_tools` para ver os campos obrigatórios e a descrição atualizada da ferramenta.',
    '- Só chame `ballx_run_partner_tool` depois de confirmar os dados obrigatórios com o cliente.',
    '- Nunca invente disponibilidade, valores de orçamento ou distâncias.',
  ].join('\n')
}

/**
 * Compose multiple independent `GeminiToolRuntime` instances into a single
 * runtime dispatched by declared function name.
 */
export function mergeGeminiToolRuntimes(
  runtimes: GeminiToolRuntime[],
): GeminiToolRuntime | undefined {
  if (runtimes.length === 0) return undefined
  if (runtimes.length === 1) return runtimes[0]

  const maxHops = Math.min(6, Math.max(...runtimes.map((r) => r.maxHops ?? 4)))
  return {
    declarations: runtimes.flatMap((r) => r.declarations),
    maxHops,
    execute: async (name, args) => {
      const target = runtimes.find((r) =>
        r.declarations.some((d) => d.name === name),
      )
      if (!target) {
        return { ok: false, error: `Unknown tool: ${name}` }
      }
      return target.execute(name, args)
    },
  }
}
