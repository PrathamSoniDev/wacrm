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
  /** Store vendor ID passed as required `?loja=<id>` on BALLX Parceiros / Reserva routes. */
  loja?: number | string | null
  defaultPartnerId?: number | null
  /** Verified customer WhatsApp phone (digits-only recommended) sent as `telefone` on `/ferramenta/acao`. */
  customerPhone?: string | null
  onToolCall?: (info: {
    toolName: string
    args: Record<string, unknown>
    ok: boolean
    status?: number
  }) => void
}

function normalizeDigits(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return ''
  return String(raw).replace(/\D+/g, '')
}

function resolveLojaParam(ctx: BallxPartnerToolContext): string {
  if (ctx.loja !== undefined && ctx.loja !== null) {
    const clean = String(ctx.loja).trim()
    if (clean) return clean
  }
  if (ctx.defaultPartnerId && ctx.defaultPartnerId > 0) {
    return String(ctx.defaultPartnerId)
  }
  return ''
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
      'Execute a dynamic partner tool action previously discovered via ballx_list_partner_tools (including BALLX Reserva 1.8.0 actions: pontos, buscar, servicos, equipe, dias, horarios, orcamento, reservar, minhas, cancelar, promoter_quem, promoter_lista). Pass required fields inside dados (e.g. lat/lng, servico, data, inicio, saida, profissional, atributos, adultos, criancas, cafe, placa, cpf, ref, carro_ok, tem_ballx).',
    parameters: {
      type: 'OBJECT',
      properties: {
        parceiro: {
          type: 'STRING',
          description: 'Optional partner ID.',
        },
        ferramenta: {
          type: 'STRING',
          description: 'Tool identifier returned by ballx_list_partner_tools (e.g. "reserva").',
        },
        acao: {
          type: 'STRING',
          description: 'Action name returned by ballx_list_partner_tools (e.g. pontos, buscar, servicos, equipe, dias, horarios, orcamento, reservar, minhas, cancelar, promoter_quem, promoter_lista).',
        },
        dados: {
          type: 'OBJECT',
          description:
            'Key-value payload matching the tool expected fields (e.g. lat, lng, cep, servico, data, mes, inicio, saida, profissional, quantidade, nome, adultos, criancas, cafe, atributos, placa, cpf, ref, carro_ok, aceite, tem_ballx).',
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
  const loja = resolveLojaParam(ctx)

  switch (name) {
    case 'ballx_list_partner_tools': {
      const parceiroRaw =
        rawArgs.parceiro !== undefined && String(rawArgs.parceiro).trim()
          ? String(rawArgs.parceiro).trim()
          : ctx.defaultPartnerId
            ? String(ctx.defaultPartnerId)
            : ''
      const params = new URLSearchParams()
      if (loja) params.set('loja', loja)
      if (parceiroRaw) params.set('parceiro', parceiroRaw)
      const qs = params.toString()
      result = await partnerToolFetch(ctx.cfg, 'GET', `/ferramentas${qs ? `?${qs}` : ''}`)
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
      const parceiroVal: number | string | undefined = parceiroRaw
        ? /^\d+$/.test(parceiroRaw)
          ? Number(parceiroRaw)
          : parceiroRaw
        : undefined
      const dados =
        rawArgs.dados &&
        typeof rawArgs.dados === 'object' &&
        !Array.isArray(rawArgs.dados)
          ? (rawArgs.dados as Record<string, unknown>)
          : {}
      const telefone =
        normalizeDigits(ctx.customerPhone) || normalizeDigits(rawArgs.telefone)
      const payload: Record<string, unknown> = {
        ferramenta,
        acao,
        dados,
        ...(parceiroVal !== undefined ? { parceiro: parceiroVal } : {}),
        ...(telefone ? { telefone } : {}),
      }
      const query = loja ? `?loja=${encodeURIComponent(loja)}` : ''
      result = await partnerToolFetch(ctx.cfg, 'POST', `/ferramenta/acao${query}`, payload)
      break
    }
    case 'ballx_find_nearby_partners': {
      const params = new URLSearchParams()
      if (loja) params.set('loja', loja)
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
    '### Ferramentas Dinâmicas de Parceiros, Localização & BALLX Reserva 1.8.0',
    '- Quando o cliente enviar um pino de localização no WhatsApp (`[WhatsApp Location Pin: ... lat,lng]`), extraia `lat` e `lng` diretamente dessas coordenadas e use `ballx_find_nearby_partners` (ou passe `lat`/`lng` em `ballx_run_partner_tool`).',
    '- Se o cliente informar um CEP, use `ballx_find_nearby_partners` com `cep`.',
    '- Antes de executar qualquer serviço dinâmico (guincho, agendamento, reserva, orçamento), chame `ballx_list_partner_tools` para ler as ações e campos atualizados (nunca faça hard-code). Toda resposta traz `ok` e um `texto` pronto em português que pode ser reutilizado diretamente.',
    '- Só chame `ballx_run_partner_tool` depois de confirmar os dados obrigatórios com o cliente. Nunca invente disponibilidade, valores de orçamento ou distâncias.',
    '- **Pagamento (Reserva):** O bot nunca cobra online — reservas feitas pelo bot são pagas no balcão. Se o cliente quiser pagar online, envie o link do serviço retornado por `servicos`.',
    '- **Desconto BALLX:** Antes de chamar `orcamento` ou `reservar`, pergunte: "Você tem BALLX na sua carteira?". Se sim, envie `tem_ballx: true` em `orcamento` e `reservar` (o orçamento mostra o preço `com_ballx`). Se não, ofereça explicar como conseguir BALLX.',
    '- **Barbearia / Salão (equipe):** Chame `servicos` -> `equipe` (com `servico` e `data`) para listar profissionais e horários livres -> `reservar` com `profissional` (ID retornado por `equipe`). Para 2+ serviços (ex.: corte + barba), faça chamadas `reservar` em sequência, uma por serviço.',
    '- **Hotel:** Chame `servicos` -> peça check-in (`inicio`), check-out (`saida`), `adultos`, `criancas` e `cafe` (true/false) -> `orcamento` -> `reservar` com `nome`.',
    '- **Locação de carros:** Chame `servicos` -> datas e opções (`atributos`) -> peça confirmação de idade mínima e CNH e só envie `carro_ok: true` depois que o cliente confirmar -> `orcamento` -> `reservar`.',
    '- **Parceiro com várias unidades:** Se o cliente informar dia e hora, chame `buscar` (verifica todas as unidades); caso contrário, chame `pontos` e pergunte qual unidade prefere.',
    '- **Lista VIP / Promoters / Oficina:** Se a primeira mensagem contiver `(ref: ...)`, envie esse texto em `ref` (pode deixar `inicio` vazio). Promoters usam `promoter_quem` -> `promoter_lista`. Oficina/estética automotiva exige `placa`.',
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
