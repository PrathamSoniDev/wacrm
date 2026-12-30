import { NextResponse } from 'next/server'
import { logAdminAction, requirePlatformAdmin } from '@/lib/admin/auth'
import { toErrorResponse } from '@/lib/auth/account'
import { ingestDocument } from '@/lib/ai/knowledge'
import { encrypt } from '@/lib/whatsapp/encryption'

export const dynamic = 'force-dynamic'

const ALLOWED_THINKING = new Set(['low', 'medium', 'high'])
const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
])

interface AccountRow {
  id: string
  name: string
  external_merchant_id: string | null
  partner_plan: string | null
  partner_status: string | null
  partner_config: Record<string, unknown> | null
}

/**
 * GET /api/admin/ballx/controls
 * Returns all BALLX partner workspaces with their AI model, thinking level,
 * feature switches, auto-reply cap overrides, and live KB embedding stats.
 */
export async function GET() {
  try {
    const { admin } = await requirePlatformAdmin()

    const { data: accounts, error } = await admin
      .from('accounts')
      .select(
        'id, name, external_merchant_id, partner_plan, partner_status, partner_config',
      )
      .eq('partner_source', 'ballx')
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json(
        { error: 'Failed to load BALLX workspaces.' },
        { status: 500 },
      )
    }

    const rows = (accounts ?? []) as AccountRow[]
    const ids = rows.map((a) => a.id)

    const { data: aiConfigs } =
      ids.length > 0
        ? await admin
            .from('ai_configs')
            .select(
              'account_id, provider, model, is_active, auto_reply_enabled, auto_reply_max_per_conversation',
            )
            .in('account_id', ids)
        : { data: [] }

    const cfgByAccount = new Map(
      (aiConfigs ?? []).map((c) => [c.account_id as string, c]),
    )

    const workspaces = await Promise.all(
      rows.map(async (acct) => {
        const ai = cfgByAccount.get(acct.id)
        const pcfg =
          acct.partner_config &&
          typeof acct.partner_config === 'object' &&
          !Array.isArray(acct.partner_config)
            ? acct.partner_config
            : {}

        const [docsRes, chunksRes, embeddedRes] = await Promise.all([
          admin
            .from('ai_knowledge_documents')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', acct.id),
          admin
            .from('ai_knowledge_chunks')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', acct.id),
          admin
            .from('ai_knowledge_chunks')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', acct.id)
            .not('embedding', 'is', null),
        ])

        const override =
          typeof pcfg.ai_auto_reply_max_override === 'number' &&
          Number.isFinite(pcfg.ai_auto_reply_max_override)
            ? pcfg.ai_auto_reply_max_override
            : null

        return {
          accountId: acct.id,
          name: acct.name,
          externalMerchantId: acct.external_merchant_id,
          plan: acct.partner_plan,
          status: acct.partner_status,
          model: (ai?.model as string | undefined) ?? 'gemini-3.5-flash-lite',
          isActive: Boolean(ai?.is_active ?? true),
          autoReplyEnabled: Boolean(ai?.auto_reply_enabled ?? true),
          autoReplyMaxPerConversation:
            override !== null
              ? override
              : ((ai?.auto_reply_max_per_conversation as number | undefined) ?? 10),
          thinkingLevel:
            typeof pcfg.ai_thinking_level === 'string'
              ? pcfg.ai_thinking_level
              : '',
          semanticSearchEnabled: pcfg.ai_semantic_search_enabled === true,
          faqFirstHandoff: pcfg.ai_faq_first_handoff === true,
          locationContextEnabled: pcfg.ai_location_context_enabled !== false,
          partnerToolsEnabled: pcfg.ballx_partner_tools_enabled !== false,
          raffleToolsEnabled: pcfg.ballx_raffle_tools_enabled !== false,
          hasPlatformBotKey:
            (typeof pcfg.ballx_platform_bot_key_enc === 'string' &&
              pcfg.ballx_platform_bot_key_enc.length > 0) ||
            Boolean(process.env.BALLX_PLATFORM_BOT_KEY?.trim()),
          kbDocsCount: docsRes.count ?? 0,
          kbChunksCount: chunksRes.count ?? 0,
          kbEmbeddedChunksCount: embeddedRes.count ?? 0,
        }
      }),
    )

    return NextResponse.json({
      workspaces,
      availableModels: Array.from(ALLOWED_MODELS),
      platformGeminiConfigured: Boolean(
        process.env.PLATFORM_GEMINI_API_KEY?.trim(),
      ),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * PATCH /api/admin/ballx/controls
 * Updates AI model, thinking level, auto-reply cap override, tool switches,
 * and optional encrypted BALLX platform bot key for a partner workspace.
 */
export async function PATCH(request: Request) {
  try {
    const ctx = await requirePlatformAdmin('super_admin')
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null

    const accountId =
      typeof body?.accountId === 'string' ? body.accountId.trim() : ''
    if (!accountId) {
      return NextResponse.json(
        { error: 'accountId is required.' },
        { status: 400 },
      )
    }

    const { data: account, error: lookupErr } = await ctx.admin
      .from('accounts')
      .select('id, name, external_merchant_id, partner_config')
      .eq('id', accountId)
      .eq('partner_source', 'ballx')
      .maybeSingle()

    if (lookupErr || !account) {
      return NextResponse.json(
        { error: 'BALLX workspace not found.' },
        { status: 404 },
      )
    }

    const currentCfg =
      account.partner_config &&
      typeof account.partner_config === 'object' &&
      !Array.isArray(account.partner_config)
        ? { ...(account.partner_config as Record<string, unknown>) }
        : {}

    const aiPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }
    const changed: string[] = []

    if (typeof body?.model === 'string' && body.model.trim()) {
      const m = body.model.trim().replace(/^models\//i, '')
      aiPatch.model = m
      changed.push(`model=${m}`)
    }
    if (typeof body?.autoReplyEnabled === 'boolean') {
      aiPatch.auto_reply_enabled = body.autoReplyEnabled
      changed.push(`auto_reply_enabled=${body.autoReplyEnabled}`)
    }
    if (typeof body?.isActive === 'boolean') {
      aiPatch.is_active = body.isActive
      changed.push(`is_active=${body.isActive}`)
    }
    if (
      typeof body?.autoReplyMaxPerConversation === 'number' &&
      Number.isFinite(body.autoReplyMaxPerConversation)
    ) {
      const val = Math.max(
        0,
        Math.min(10000, Math.floor(body.autoReplyMaxPerConversation)),
      )
      currentCfg.ai_auto_reply_max_override = val
      aiPatch.auto_reply_max_per_conversation =
        val === 0 ? 20 : Math.max(1, Math.min(20, val))
      changed.push(`max_per_conv=${val === 0 ? 'unlimited' : val}`)
    }

    if (body && 'thinkingLevel' in body) {
      const tl =
        typeof body.thinkingLevel === 'string'
          ? body.thinkingLevel.trim().toLowerCase()
          : ''
      if (!tl) {
        delete currentCfg.ai_thinking_level
        changed.push('thinking_level=default')
      } else if (ALLOWED_THINKING.has(tl)) {
        currentCfg.ai_thinking_level = tl
        changed.push(`thinking_level=${tl}`)
      }
    }

    const boolMap: Array<[string, string]> = [
      ['semanticSearchEnabled', 'ai_semantic_search_enabled'],
      ['faqFirstHandoff', 'ai_faq_first_handoff'],
      ['locationContextEnabled', 'ai_location_context_enabled'],
      ['partnerToolsEnabled', 'ballx_partner_tools_enabled'],
      ['raffleToolsEnabled', 'ballx_raffle_tools_enabled'],
    ]
    for (const [bodyKey, cfgKey] of boolMap) {
      if (typeof body?.[bodyKey] === 'boolean') {
        currentCfg[cfgKey] = body[bodyKey]
        changed.push(`${cfgKey}=${String(body[bodyKey])}`)
      }
    }

    if (
      typeof body?.platformBotKey === 'string' &&
      body.platformBotKey.trim()
    ) {
      currentCfg.ballx_platform_bot_key_enc = encrypt(body.platformBotKey.trim())
      changed.push('platform_bot_key=[UPDATED]')
    }

    if (Object.keys(aiPatch).length > 1) {
      await ctx.admin
        .from('ai_configs')
        .update(aiPatch)
        .eq('account_id', accountId)
    }

    const { error: acctErr } = await ctx.admin
      .from('accounts')
      .update({
        partner_config: currentCfg,
        updated_at: new Date().toISOString(),
      })
      .eq('id', accountId)

    if (acctErr) {
      return NextResponse.json(
        { error: 'Failed to save partner controls.' },
        { status: 500 },
      )
    }

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action: 'admin.partner_controls.updated',
      targetType: 'partner_merchant',
      targetId: (account.external_merchant_id as string | null) ?? accountId,
      metadata: {
        account_id: accountId,
        workspace_name: account.name,
        changed,
      },
    })

    return NextResponse.json({ ok: true, changed })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/admin/ballx/controls
 * Runs administrative maintenance actions (currently: `reindex_kb` with
 * Gemini 1536-dim embeddings).
 */
export async function POST(request: Request) {
  try {
    const ctx = await requirePlatformAdmin('super_admin')
    const body = (await request.json().catch(() => null)) as {
      action?: string
      accountId?: string
    } | null

    if (body?.action !== 'reindex_kb' || !body.accountId?.trim()) {
      return NextResponse.json(
        { error: 'action="reindex_kb" and accountId are required.' },
        { status: 400 },
      )
    }

    const platformKey = process.env.PLATFORM_GEMINI_API_KEY?.trim()
    if (!platformKey) {
      return NextResponse.json(
        { error: 'PLATFORM_GEMINI_API_KEY is not configured.' },
        { status: 503 },
      )
    }

    const accountId = body.accountId.trim()
    const { data: account } = await ctx.admin
      .from('accounts')
      .select('id, external_merchant_id, partner_config')
      .eq('id', accountId)
      .eq('partner_source', 'ballx')
      .maybeSingle()

    if (!account) {
      return NextResponse.json(
        { error: 'BALLX workspace not found.' },
        { status: 404 },
      )
    }

    const { data: docs, error: docsErr } = await ctx.admin
      .from('ai_knowledge_documents')
      .select('id, content')
      .eq('account_id', accountId)

    if (docsErr) {
      return NextResponse.json(
        { error: 'Failed to load knowledge documents.' },
        { status: 500 },
      )
    }

    let docsProcessed = 0
    let failed = 0
    for (const doc of docs ?? []) {
      const content = typeof doc.content === 'string' ? doc.content : ''
      if (!content.trim()) continue
      try {
        const res = await ingestDocument(
          ctx.admin,
          accountId,
          { embeddingsApiKey: platformKey },
          doc.id as string,
          content,
        )
        if (res.keywordOnly) failed += 1
        else docsProcessed += 1
      } catch {
        failed += 1
      }
    }

    const nextCfg = {
      ...((account.partner_config as Record<string, unknown> | null) ?? {}),
      ai_semantic_search_enabled: true,
    }
    await ctx.admin
      .from('accounts')
      .update({ partner_config: nextCfg, updated_at: new Date().toISOString() })
      .eq('id', accountId)

    const { count: embeddedChunks } = await ctx.admin
      .from('ai_knowledge_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .not('embedding', 'is', null)

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action: 'admin.knowledge.reindexed',
      targetType: 'partner_merchant',
      targetId: (account.external_merchant_id as string | null) ?? accountId,
      metadata: {
        account_id: accountId,
        docs_processed: docsProcessed,
        chunks_embedded: embeddedChunks ?? 0,
        failed,
      },
    })

    return NextResponse.json({
      ok: true,
      docsProcessed,
      chunksEmbedded: embeddedChunks ?? 0,
      failed,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
