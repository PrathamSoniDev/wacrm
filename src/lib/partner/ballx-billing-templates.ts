import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import { decrypt } from '@/lib/whatsapp/encryption'
import { submitMessageTemplate } from '@/lib/whatsapp/meta-api'
import { normalizeStatus } from '@/lib/whatsapp/template-status-normalize'

const META_API_VERSION = 'v21.0'
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`

export interface BallxBillingTemplateDef {
  name: string
  category: 'UTILITY'
  localCategory: 'Utility'
  language: 'pt_BR'
  bodyText: string
  sampleValues: string[]
}

export const BALLX_TEMPLATE_SAMPLES = [
  'João Silva',
  'WhatsApp Pro BALLX',
  '30/01/2027',
  'https://ballx.store/finalizar-compra/',
]

/**
 * Exact 6 approved pt_BR UTILITY Meta WhatsApp templates from BALLX's
 * Staging Test Report (page 7).
 *
 * Variables: {{1}} customer name, {{2}} plan name, {{3}} date, {{4}} link.
 * Each body MUST end with "Equipe BALLX" on its own last line so Meta
 * accepts the template without rejecting trailing variables.
 */
export const BALLX_BILLING_TEMPLATES: readonly BallxBillingTemplateDef[] = [
  {
    name: 'ballx_cobranca_aviso',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, seu plano {{2}} vence em {{3}}. Para manter seus benefícios, a renovação pode ser feita por este link: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
  {
    name: 'ballx_cobranca_renovacao',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, a renovação do seu plano {{2}} já está disponível. Vencimento: {{3}}. O link abre direto no pagamento: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
  {
    name: 'ballx_cobranca_vencido',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, seu plano {{2}} venceu em {{3}}. Para regularizar, é só pagar por este link: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
  {
    name: 'ballx_cobranca_reativacao',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, seu plano {{2}} está vencido desde {{3}}. Se quiser reativar, o pagamento pode ser feito aqui: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
  {
    name: 'ballx_cobranca_cancelado',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, seu plano {{2}} foi cancelado em {{3}}. Para assinar de novo, acesse: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
  {
    name: 'ballx_cobranca_confirmada',
    category: 'UTILITY',
    localCategory: 'Utility',
    language: 'pt_BR',
    bodyText:
      'Olá {{1}}, o pagamento do seu plano {{2}} foi confirmado. Próximo vencimento: {{3}}. Detalhes da sua assinatura: {{4}}\nEquipe BALLX',
    sampleValues: BALLX_TEMPLATE_SAMPLES,
  },
] as const

export interface SeedTemplateResult {
  name: string
  action: 'created' | 'exists' | 'error'
  status: string | null
  meta_template_id?: string | null
  error?: string
}

export interface SeedBallxBillingTemplatesOutput {
  ok: boolean
  error?: string
  results: SeedTemplateResult[]
}

interface MetaTemplateRow {
  id: string
  name: string
  language: string
  status: string
  category?: string
}

/**
 * Ensures all 6 exact BALLX billing UTILITY templates exist on the
 * workspace's connected Meta WABA and are mirrored into `message_templates`.
 * Never throws on partial Meta failures so callers can log/surface per-template status.
 */
export async function seedBallxBillingTemplates(
  db: SupabaseClient,
  accountId: string,
): Promise<SeedBallxBillingTemplatesOutput> {
  const { data: config, error: cfgErr } = await db
    .from('whatsapp_config')
    .select('waba_id, access_token, status')
    .eq('account_id', accountId)
    .maybeSingle()

  if (cfgErr || !config?.waba_id || !config?.access_token) {
    return {
      ok: false,
      error: 'WhatsApp WABA is not connected for this workspace.',
      results: [],
    }
  }

  let accessToken: string
  try {
    accessToken = decrypt(config.access_token)
  } catch {
    return {
      ok: false,
      error: 'Stored WhatsApp token could not be decrypted.',
      results: [],
    }
  }

  // 1. Fetch existing templates from Meta WABA (best-effort)
  const existingMap = new Map<string, MetaTemplateRow>()
  try {
    let nextUrl: string | null =
      `${META_API_BASE}/${encodeURIComponent(config.waba_id)}/message_templates?limit=100&fields=id,name,language,status,category`
    let pages = 0
    while (nextUrl && pages < 5) {
      pages++
      const res: Response = await fetch(nextUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) break
      const json = (await res.json().catch(() => null)) as {
        data?: MetaTemplateRow[]
        paging?: { next?: string }
      } | null
      for (const tpl of json?.data ?? []) {
        if (tpl.name && tpl.language) {
          existingMap.set(`${tpl.name}:${tpl.language}`, tpl)
        }
      }
      nextUrl = json?.paging?.next ?? null
    }
  } catch (err) {
    console.warn('[ballx-billing-templates] list warning:', err)
  }

  const auditUserId = await resolveAuditUserId(db, accountId)
  const results: SeedTemplateResult[] = []

  // 2. Submit missing templates and upsert all 6 into local `message_templates`
  for (const def of BALLX_BILLING_TEMPLATES) {
    const key = `${def.name}:${def.language}`
    const existing = existingMap.get(key)

    let metaId: string | null = existing?.id ?? null
    let metaStatus: string = existing?.status ?? 'PENDING'
    let action: SeedTemplateResult['action'] = existing ? 'exists' : 'created'
    let errMsg: string | undefined

    if (!existing) {
      try {
        const submitted = await submitMessageTemplate({
          wabaId: config.waba_id,
          accessToken,
          payload: {
            name: def.name,
            category: def.category,
            language: def.language,
            components: [
              {
                type: 'BODY',
                text: def.bodyText,
                example: { body_text: [def.sampleValues] },
              },
            ],
          },
        })
        metaId = submitted.id
        metaStatus = submitted.status || 'PENDING'
      } catch (err) {
        action = 'error'
        errMsg = err instanceof Error ? err.message : 'Meta template submit failed'
        metaStatus = 'ERROR'
      }
    }

    if (action !== 'error') {
      const normalized = normalizeStatus(metaStatus)
      const row = {
        account_id: accountId,
        name: def.name,
        category: def.localCategory,
        language: def.language,
        header_type: null,
        header_content: null,
        body_text: def.bodyText,
        footer_text: null,
        buttons: [],
        sample_values: { body: def.sampleValues },
        status: normalized,
        meta_template_id: metaId,
        updated_at: new Date().toISOString(),
      }

      const { data: localMatches } = await db
        .from('message_templates')
        .select('id')
        .eq('account_id', accountId)
        .eq('name', def.name)
        .eq('language', def.language)
        .limit(1)

      const localRow = localMatches?.[0]
      if (localRow?.id) {
        await db
          .from('message_templates')
          .update(row)
          .eq('id', localRow.id)
          .eq('account_id', accountId)
      } else {
        await db
          .from('message_templates')
          .insert({ ...row, user_id: auditUserId })
      }
    }

    results.push({
      name: def.name,
      action,
      status: action === 'error' ? null : normalizeStatus(metaStatus),
      meta_template_id: metaId,
      ...(errMsg ? { error: errMsg } : {}),
    })
  }

  return {
    ok: results.some((r) => r.action !== 'error'),
    results,
  }
}
