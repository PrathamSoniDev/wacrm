import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { resolveAuditUserId } from '@/lib/api/v1/contacts'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { decrypt } from '@/lib/whatsapp/encryption'
import { normalizeStatus } from '@/lib/whatsapp/template-status-normalize'
import type { TemplateButton, TemplateSampleValues } from '@/types'

type Params = { params: Promise<{ id: string }> }

const META_API_VERSION = 'v21.0'
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`

interface MetaButton {
  type: string
  text: string
  url?: string
  phone_number?: string
  example?: string[] | string
}

interface MetaTemplateComponent {
  type: string
  text?: string
  format?: string
  buttons?: MetaButton[]
  example?: {
    header_text?: string[]
    header_handle?: string[]
    body_text?: string[][]
  }
}

interface MetaTemplate {
  id: string
  name: string
  language: string
  status: string
  category: string
  components?: MetaTemplateComponent[]
  quality_score?: { score?: string } | string
}

function normalizeCategory(meta: string): 'Marketing' | 'Utility' | 'Authentication' {
  const upper = meta.toUpperCase()
  if (upper === 'UTILITY') return 'Utility'
  if (upper === 'AUTHENTICATION') return 'Authentication'
  return 'Marketing'
}

function normalizeQualityScore(
  raw: MetaTemplate['quality_score'],
): 'GREEN' | 'YELLOW' | 'RED' | null {
  const score = typeof raw === 'string' ? raw : raw?.score ? String(raw.score) : null
  if (!score) return null
  const upper = score.toUpperCase()
  return upper === 'GREEN' || upper === 'YELLOW' || upper === 'RED'
    ? (upper as 'GREEN' | 'YELLOW' | 'RED')
    : null
}

function parseButtons(metaButtons: MetaButton[] | undefined): TemplateButton[] {
  if (!metaButtons?.length) return []
  const out: TemplateButton[] = []
  for (const b of metaButtons) {
    switch (b.type?.toUpperCase()) {
      case 'QUICK_REPLY':
        out.push({ type: 'QUICK_REPLY', text: b.text })
        break
      case 'URL':
        out.push({
          type: 'URL',
          text: b.text,
          url: b.url ?? '',
          example: Array.isArray(b.example) ? b.example[0] : b.example,
        })
        break
      case 'PHONE_NUMBER':
        out.push({
          type: 'PHONE_NUMBER',
          text: b.text,
          phone_number: b.phone_number ?? '',
        })
        break
      case 'COPY_CODE':
        out.push({
          type: 'COPY_CODE',
          text: b.text,
          example: Array.isArray(b.example) ? b.example[0] ?? '' : b.example ?? '',
        })
        break
    }
  }
  return out
}

function extractSampleValues(
  body: MetaTemplateComponent | undefined,
  header: MetaTemplateComponent | undefined,
): TemplateSampleValues | null {
  const bodySample = body?.example?.body_text?.[0]
  const headerSample = header?.example?.header_text
  if (!bodySample?.length && !headerSample?.length) return null
  const sv: TemplateSampleValues = {}
  if (bodySample?.length) sv.body = bodySample
  if (headerSample?.length) sv.header = headerSample
  return sv
}

/**
 * GET /api/partner/v1/merchants/[id]/templates
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('message_templates')
    .select(
      'id, name, language, category, status, header_type, header_content, body_text, footer_text, buttons, sample_values, quality_score, rejection_reason, updated_at',
    )
    .eq('account_id', account.id)
    .order('updated_at', { ascending: false })
    .limit(100)

  if (error) {
    return NextResponse.json({ error: 'Failed to list templates.' }, { status: 500 })
  }

  return NextResponse.json({ templates: data ?? [] })
}

/**
 * POST /api/partner/v1/merchants/[id]/templates
 * - `{ action: 'sync' }` pulls templates from Meta Graph API into message_templates
 * - `{ action: 'create', name, category, language, body_text, footer_text }` creates a draft
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    action?: unknown
    name?: unknown
    category?: unknown
    language?: unknown
    body_text?: unknown
    footer_text?: unknown
  } | null

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.template.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed WhatsApp template (POST)',
  })

  const action = typeof body?.action === 'string' ? body.action.trim().toLowerCase() : 'create'

  if (action === 'sync') {
    const { data: config } = await db
      .from('whatsapp_config')
      .select('waba_id, access_token')
      .eq('account_id', account.id)
      .maybeSingle()

    if (!config?.waba_id || !config?.access_token) {
      return NextResponse.json(
        { error: 'WhatsApp WABA is not connected for this workspace.' },
        { status: 400 },
      )
    }

    let accessToken: string
    try {
      accessToken = decrypt(config.access_token)
    } catch {
      return NextResponse.json(
        { error: 'Stored WhatsApp token could not be decrypted.' },
        { status: 500 },
      )
    }

    const metaTemplates: MetaTemplate[] = []
    let nextUrl: string | null = `${META_API_BASE}/${config.waba_id}/message_templates?limit=100&fields=id,name,language,status,category,components,quality_score`
    let pages = 0
    while (nextUrl && pages < 10) {
      pages++
      const res: Response = await fetch(nextUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) {
        let msg = `Meta API error (${res.status})`
        try {
          const j = (await res.json()) as { error?: { message?: string } }
          if (j?.error?.message) msg = j.error.message
        } catch {
          // keep fallback
        }
        return NextResponse.json({ error: msg }, { status: 502 })
      }
      const json = (await res.json()) as { data?: MetaTemplate[]; paging?: { next?: string } }
      if (json.data) metaTemplates.push(...json.data)
      nextUrl = json.paging?.next ?? null
    }

    const auditUserId = await resolveAuditUserId(db, account.id)
    let inserted = 0
    let updated = 0

    for (const tpl of metaTemplates) {
      const comps = tpl.components ?? []
      const bodyComp = comps.find((c) => c.type === 'BODY')
      const headerComp = comps.find((c) => c.type === 'HEADER')
      const footerComp = comps.find((c) => c.type === 'FOOTER')
      const buttonsComp = comps.find((c) => c.type === 'BUTTONS')
      const headerFormat = headerComp?.format?.toUpperCase()
      const headerType =
        headerFormat === 'TEXT' ||
        headerFormat === 'IMAGE' ||
        headerFormat === 'VIDEO' ||
        headerFormat === 'DOCUMENT'
          ? headerFormat.toLowerCase()
          : null

      const row = {
        account_id: account.id,
        name: tpl.name,
        category: normalizeCategory(tpl.category),
        language: tpl.language,
        header_type: headerType,
        header_content: headerComp?.text ?? null,
        header_handle: headerComp?.example?.header_handle?.[0] ?? null,
        body_text: bodyComp?.text ?? '',
        footer_text: footerComp?.text ?? null,
        buttons: parseButtons(buttonsComp?.buttons),
        sample_values: extractSampleValues(bodyComp, headerComp),
        status: normalizeStatus(tpl.status),
        meta_template_id: tpl.id,
        quality_score: normalizeQualityScore(tpl.quality_score),
        updated_at: new Date().toISOString(),
      }

      const { data: matches } = await db
        .from('message_templates')
        .select('id')
        .eq('account_id', account.id)
        .eq('name', tpl.name)
        .eq('language', tpl.language)
        .limit(1)
      const existing = matches?.[0]

      if (existing?.id) {
        const { error: updErr } = await db
          .from('message_templates')
          .update(row)
          .eq('id', existing.id)
          .eq('account_id', account.id)
        if (!updErr) updated++
      } else {
        const { error: insErr } = await db
          .from('message_templates')
          .insert({ ...row, user_id: auditUserId })
        if (!insErr) inserted++
      }
    }

    return NextResponse.json({
      synced: true,
      total: metaTemplates.length,
      inserted,
      updated,
    })
  }

  // Create local draft template
  const rawName = typeof body?.name === 'string' ? body.name.trim().toLowerCase() : ''
  const name = rawName.replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
  const bodyText = typeof body?.body_text === 'string' ? body.body_text.trim() : ''
  const footerText =
    typeof body?.footer_text === 'string' ? body.footer_text.trim().slice(0, 60) || null : null
  const language =
    typeof body?.language === 'string' && body.language.trim() ? body.language.trim() : 'pt_BR'
  const category = normalizeCategory(typeof body?.category === 'string' ? body.category : 'UTILITY')

  if (!name || !bodyText) {
    return NextResponse.json({ error: 'name and body_text are required.' }, { status: 400 })
  }

  const auditUserId = await resolveAuditUserId(db, account.id)
  const { data: created, error } = await db
    .from('message_templates')
    .insert({
      account_id: account.id,
      user_id: auditUserId,
      name: name.slice(0, 120),
      category,
      language,
      body_text: bodyText.slice(0, 1024),
      footer_text: footerText,
      status: 'DRAFT',
    })
    .select(
      'id, name, language, category, status, header_type, header_content, body_text, footer_text, quality_score, updated_at',
    )
    .single()

  if (error || !created) {
    return NextResponse.json({ error: 'Failed to create template draft.' }, { status: 500 })
  }

  return NextResponse.json({ template: created }, { status: 201 })
}

/**
 * DELETE /api/partner/v1/merchants/[id]/templates?template_id=...
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const url = new URL(request.url)
  let templateId = url.searchParams.get('template_id')?.trim() ?? ''
  if (!templateId) {
    const body = (await request.json().catch(() => null)) as { template_id?: unknown } | null
    templateId = typeof body?.template_id === 'string' ? body.template_id.trim() : ''
  }
  if (!templateId) {
    return NextResponse.json({ error: 'template_id is required.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.template.deleted',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed WhatsApp template (DELETE)',
  })

  const { error } = await db
    .from('message_templates')
    .delete()
    .eq('id', templateId)
    .eq('account_id', account.id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete template.' }, { status: 500 })
  }

  return NextResponse.json({ deleted: true, template_id: templateId })
}
