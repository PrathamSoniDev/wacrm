import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { loadAiConfig } from '@/lib/ai/config'
import { buildConversationContext } from '@/lib/ai/context'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { generateReply } from '@/lib/ai/generate'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { latestUserMessage } from '@/lib/ai/query'
import { formatUserFriendlyAiError } from '@/lib/ai/user-errors'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import { logAiUsage } from '@/lib/ai/usage'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string; conversationId: string }> }

/**
 * POST /api/partner/v1/merchants/[id]/conversations/[conversationId]/draft
 *
 * Generates an editable AI reply draft using the workspace's Gemini RAG config.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, conversationId } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data: conv } = await db
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('account_id', account.id)
    .maybeSingle()

  if (!conv) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  }

  let config
  try {
    config = await loadAiConfig(db, account.id)
  } catch (err) {
    console.error('[partner/ai-draft] loadAiConfig error:', err)
    return NextResponse.json(
      { error: 'AI configuration could not be decrypted.', code: 'key_decrypt_failed' },
      { status: 400 },
    )
  }

  if (!config) {
    return NextResponse.json(
      { error: 'AI assistant is not configured for this workspace.', code: 'ai_not_configured' },
      { status: 400 },
    )
  }

  const messages = await buildConversationContext(db, conversationId)
  if (messages.length === 0) {
    return NextResponse.json(
      { error: 'No messages available to draft a reply.', code: 'no_messages' },
      { status: 400 },
    )
  }

  try {
    const knowledge = await retrieveKnowledge(
      db,
      account.id,
      config,
      latestUserMessage(messages),
    )
    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'draft',
      knowledge,
    })
    const { text, usage } = await generateReply({ config, systemPrompt, messages })

    try {
      void logAiUsage(db, {
        accountId: account.id,
        conversationId,
        mode: 'draft',
        provider: config.provider,
        model: config.model,
        usage,
      })
    } catch {
      // Usage logging must never block returning the draft.
    }

    void logPartnerAuditEvent(db, {
      partnerSource: auth.partnerSource,
      action: 'partner.ai.draft_generated',
      externalMerchantId: account.external_merchant_id,
      accountId: account.id,
      method: 'POST',
      path: `/api/partner/v1/merchants/${id}/conversations/${conversationId}/draft`,
      statusCode: 200,
      summary: 'Generated AI reply draft',
      metadata: { conversation_id: conversationId, tokens: usage?.totalTokens ?? 0 },
    })

    return NextResponse.json({ draft: text })
  } catch (err) {
    console.error('[partner/ai-draft] error:', err)
    const locale =
      account.locale?.toLowerCase().startsWith('pt') === false ? 'en' : 'pt'
    const friendly = formatUserFriendlyAiError(err, locale)
    return NextResponse.json(
      { error: friendly.message, code: friendly.code },
      { status: friendly.status },
    )
  }
}
