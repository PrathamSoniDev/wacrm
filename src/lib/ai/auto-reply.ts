import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt } from './defaults'
import { buildFailureHandoffSummary, buildHandoffSummary } from './handoff'
import { logAiUsage } from './usage'
import { latestUserMessage } from './query'
import {
  engineSendText,
  loadAccountMetaCredentials,
} from '@/lib/flows/meta-send'
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { emitPartnerWebhook } from '@/lib/partner/webhooks'
import { fetchBallxStoreContext } from '@/lib/partner/ballx-store-tools'
import {
  buildBallxSalesSystemInstruction,
  createBallxCatalogToolRuntime,
  resolveCatalogConfig,
} from '@/lib/partner/ballx-catalog-api'
import {
  buildBallxPartnerToolsInstruction,
  createBallxPartnerToolsRuntime,
  mergeGeminiToolRuntimes,
} from '@/lib/partner/ballx-partner-tools'
import {
  buildBallxRaffleSystemInstruction,
  createBallxRaffleToolRuntime,
  fetchPendingRaffleNotices,
  markRaffleNoticesSeen,
  resolveRaffleConfig,
} from '@/lib/partner/ballx-raffle-tools'
import { logPlatformEvent } from '@/lib/admin/activity'
import type { GeminiToolRuntime } from './types'

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid of the customer message we're replying to. When set,
   *  a typing indicator (which also marks it read) is shown while the
   *  reply is generated. Optional so older callers keep working. */
  inboundMessageId?: string
}

/**
 * AI auto-reply for a freshly-arrived inbound message.
 *
 * Invoked from the WhatsApp webhook's `after()` block, only when no
 * deterministic flow consumed the message (flows win). Mirrors the flow
 * runner's contract: it owns its try/catch and NEVER throws — a failing
 * or slow LLM call must not affect the webhook's 200 to Meta.
 *
 * Eligibility gates (any → silent no-op):
 *   - AI off / auto-reply disabled for the account
 *   - a human agent is assigned (they own the thread)
 *   - auto-reply was disabled for this conversation (prior handoff)
 *   - the per-conversation reply cap is reached
 *   - there's nothing to reply to
 *
 * The 24h WhatsApp session window is inherently open here — we're
 * reacting to a customer message that just landed — so no separate
 * window check is needed.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  try {
    const db = supabaseAdmin()

    const config = await loadAiConfig(db, accountId)
    if (!config || !config.autoReplyEnabled) return

    // Check partner workspace status, monthly reply quota config, and store-API flag.
    // Falls through safely on standard unlimited accounts (or test mocks lacking partner cols).
    const { data: partnerAcct } = await db
      .from('accounts')
      .select(
        'partner_source, external_merchant_id, partner_plan, partner_status, ai_monthly_reply_limit, partner_config, locale, owner_user_id',
      )
      .eq('id', accountId)
      .maybeSingle()

    if (
      partnerAcct?.partner_status === 'suspended' ||
      partnerAcct?.partner_status === 'canceled'
    ) {
      return
    }

    // Deterministic, user-configured responders win over the LLM — the
    // caller already excludes messages a Flow consumed. Message-level
    // automations (`new_message_received` / `keyword_match`) are
    // dispatched independently for this same inbound and may send their
    // own reply, so if the account has any active one we stand down to
    // avoid double-texting the customer. (Relationship triggers like
    // `first_inbound_message` don't count — they're not per-message
    // auto-responders.)
    const { data: autoResponders } = await db
      .from('automations')
      .select('id')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(1)
    if (autoResponders && autoResponders.length > 0) return

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr || !conv) return
    if (conv.assigned_agent_id) return // a human owns this thread
    if (conv.ai_autoreply_disabled) return // handed off / turned off here
    const effectiveMaxReplies =
      config.autoReplyMaxOverride === 0
        ? 999_999
        : typeof config.autoReplyMaxOverride === 'number' &&
            config.autoReplyMaxOverride > 0
          ? config.autoReplyMaxOverride
          : config.autoReplyMaxPerConversation
    // Cheap early-out; the authoritative cap check is the atomic claim
    // below (this read can race a concurrent inbound).
    if (conv.ai_reply_count >= effectiveMaxReplies) return

    const messages = await buildConversationContext(
      db,
      conversationId,
      undefined,
      { includeLocation: config.locationContextEnabled !== false },
    )
    if (messages.length === 0) return

    // Account-wide throttle on the shared BYO key. The per-conversation
    // cap bounds one thread; this bounds a burst across many threads (a
    // marketing blast landing 200 replies at once) so we never run the
    // owner's key past the provider's rate limit. Over the limit → skip
    // the auto-reply; the inbound still sits in the inbox for a human.
    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return
    }

    // Every gate has passed — we're committed to attempting a reply, so
    // show the customer "typing…" (and mark their message read) while the
    // retrieval + LLM round trips run. Meta clears the indicator after
    // 25 s or when our reply lands, whichever is first, so there's
    // nothing to undo on the handoff / no-text path. Strictly
    // best-effort: a failed indicator must never cost us the reply.
    if (inboundMessageId) {
      await showTypingIndicator(db, accountId, inboundMessageId)
    }

    // Ground the reply in the account's knowledge base (best-effort).
    const latestInbound = latestUserMessage(messages)
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      latestInbound,
    )

    let systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      ...(config.faqFirstHandoff ? { faqFirstHandoff: true } : {}),
    })

    // Read-only BALLX Store lookup (orders, raffles, partners, store info).
    // Strictly injects the verified inbound contact phone and enforces
    // Function 1 per-merchant API key isolation.
    const partnerCfg = (
      partnerAcct?.partner_config &&
      typeof partnerAcct.partner_config === 'object' &&
      !Array.isArray(partnerAcct.partner_config)
        ? partnerAcct.partner_config
        : {}
    ) as Record<string, unknown>
    const isInternalBallx =
      partnerAcct?.partner_plan === 'internal_ballx' ||
      partnerAcct?.external_merchant_id === 'ballx-store-main'
    const scopedStoreApiKey = isInternalBallx
      ? undefined
      : typeof partnerCfg.store_bot_api_key === 'string'
        ? partnerCfg.store_bot_api_key
        : undefined
    const merchantVendorId =
      typeof partnerCfg.ballx_vendor_id === 'number' && partnerCfg.ballx_vendor_id > 0
        ? Math.floor(partnerCfg.ballx_vendor_id)
        : typeof partnerCfg.ballx_vendor_id === 'string' &&
            /^\d+$/.test(partnerCfg.ballx_vendor_id)
          ? parseInt(partnerCfg.ballx_vendor_id, 10)
          : 0

    let contactPhone = ''
    const needContactPhone =
      partnerCfg.bot_api_enabled === true ||
      (partnerAcct?.partner_source === 'ballx' &&
        (partnerCfg.ballx_raffle_tools_enabled !== false ||
          partnerCfg.ballx_partner_tools_enabled !== false))
    if (needContactPhone) {
      const { data: contactRow } = await db
        .from('contacts')
        .select('phone')
        .eq('id', contactId)
        .eq('account_id', accountId)
        .maybeSingle()
      contactPhone = typeof contactRow?.phone === 'string' ? contactRow.phone : ''
    }

    if (partnerCfg.bot_api_enabled === true && latestInbound) {
      const storeCtx = await fetchBallxStoreContext({
        verifiedPhone: contactPhone || undefined,
        messageText: latestInbound,
        apiKey: scopedStoreApiKey,
        isInternalBallx,
        vendorId: merchantVendorId > 0 ? merchantVendorId : null,
      })
      if (storeCtx) {
        systemPrompt = `${systemPrompt}\n\n${storeCtx}`
      }
    }

    // Compose Catalog + Dynamic Partner Tools + BALLX Rifa 2.7.2 Tools
    const toolRuntimes: GeminiToolRuntime[] = []
    const catalogCfg = resolveCatalogConfig(partnerCfg)
    if (partnerAcct?.partner_source === 'ballx' && merchantVendorId > 0 && catalogCfg) {
      toolRuntimes.push(
        createBallxCatalogToolRuntime({
          cfg: catalogCfg,
          vendorId: merchantVendorId,
          plan: partnerAcct.partner_plan,
          cartSession: {
            db,
            accountId,
            sessionKey: `conv:${conversationId}`,
          },
        }),
      )
      systemPrompt = `${systemPrompt}\n\n${buildBallxSalesSystemInstruction(partnerAcct?.partner_plan)}`
    }

    const onToolCallAudit = (info: {
      toolName: string
      args: Record<string, unknown>
      ok: boolean
      status?: number
    }) => {
      void logPlatformEvent(db, {
        action: 'ai.tool.executed',
        targetType: 'conversation',
        targetId: conversationId,
        actorEmail: partnerAcct?.external_merchant_id
          ? `partner:${partnerAcct.partner_source}:${partnerAcct.external_merchant_id}`
          : 'ai:auto-reply',
        metadata: {
          account_id: accountId,
          tool_name: info.toolName,
          ok: info.ok,
          status: info.status ?? null,
          args: info.args,
        },
      })
    }

    if (
      partnerAcct?.partner_source === 'ballx' &&
      partnerCfg.ballx_partner_tools_enabled !== false &&
      catalogCfg
    ) {
      toolRuntimes.push(
        createBallxPartnerToolsRuntime({
          cfg: catalogCfg,
          loja: merchantVendorId > 0 ? merchantVendorId : null,
          defaultPartnerId: merchantVendorId > 0 ? merchantVendorId : null,
          customerPhone: contactPhone || null,
          onToolCall: onToolCallAudit,
        }),
      )
      systemPrompt = `${systemPrompt}\n\n${buildBallxPartnerToolsInstruction()}`
    }

    const raffleResolved =
      partnerAcct?.partner_source === 'ballx' &&
      partnerCfg.ballx_raffle_tools_enabled !== false
        ? resolveRaffleConfig(partnerCfg, {
            isInternalBallx,
            fallbackStoreKey: scopedStoreApiKey ?? null,
          })
        : null
    const raffleDefaultLoja =
      raffleResolved?.isPlatformKey
        ? 'todas'
        : merchantVendorId > 0
          ? String(merchantVendorId)
          : ''

    if (raffleResolved && raffleDefaultLoja) {
      toolRuntimes.push(
        createBallxRaffleToolRuntime({
          cfg: raffleResolved.cfg,
          defaultLoja: raffleDefaultLoja,
          isPlatformKey: raffleResolved.isPlatformKey,
          onToolCall: onToolCallAudit,
        }),
      )
      systemPrompt = `${systemPrompt}\n\n${buildBallxRaffleSystemInstruction()}`
    }

    const combinedTools = mergeGeminiToolRuntimes(toolRuntimes)

    // Monthly partner quota enforcement (before spending LLM tokens).
    if (typeof partnerAcct?.ai_monthly_reply_limit === 'number') {
      const { data: quotaRows, error: quotaErr } = await db.rpc(
        'consume_partner_ai_reply',
        { p_account_id: accountId },
      )
      if (quotaErr) {
        console.error(
          '[ai auto-reply] consume_partner_ai_reply failed:',
          quotaErr,
        )
        return
      }
      const quota = Array.isArray(quotaRows) ? quotaRows[0] : quotaRows
      if (quota?.crossed_90 && partnerAcct.partner_source) {
        await emitPartnerWebhook(db, {
          partnerSource: partnerAcct.partner_source,
          accountId,
          eventType: 'usage.threshold_90',
          data: {
            external_merchant_id: partnerAcct.external_merchant_id,
            used: quota.used,
            limit: quota.total_limit,
          },
        })
      }
      if (quota?.just_exhausted && partnerAcct.partner_source) {
        await emitPartnerWebhook(db, {
          partnerSource: partnerAcct.partner_source,
          accountId,
          eventType: 'usage.exhausted',
          data: {
            external_merchant_id: partnerAcct.external_merchant_id,
            used: quota.used,
            limit: quota.total_limit,
          },
        })
      }
      if (!quota?.allowed) {
        return
      }
    }

    const isPortuguese =
      partnerAcct?.partner_source === 'ballx' ||
      (typeof partnerAcct?.locale === 'string' &&
        partnerAcct.locale.toLowerCase().startsWith('pt'))

    let replyResult: Awaited<ReturnType<typeof generateReply>>
    try {
      replyResult = await generateReply({
        config,
        systemPrompt,
        messages,
        ...(combinedTools ? { tools: combinedTools } : {}),
      })
    } catch (aiErr) {
      console.error(
        '[ai auto-reply] all AI layers failed — sending customer fallback & handing off:',
        aiErr,
      )
      // Avoid spamming duplicate fallback messages if a newer customer message
      // already arrived and will be processed by a subsequent run.
      if (
        inboundMessageId &&
        (await hasNewerInbound(db, conversationId, inboundMessageId))
      ) {
        return
      }

      const summary = buildFailureHandoffSummary({ messages, isPortuguese })
      await db
        .from('conversations')
        .update({ ai_autoreply_disabled: true, ai_handoff_summary: summary })
        .eq('id', conversationId)

      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }

      const fallbackMessage = isPortuguese
        ? 'Já te respondo! Um atendente vai continuar seu atendimento por aqui em instantes.'
        : 'Thanks for your message! A human agent will take over and reply to you shortly.'

      let fallbackSent = false
      try {
        await engineSendText({
          accountId,
          userId: configOwnerUserId,
          conversationId,
          contactId,
          text: fallbackMessage,
          aiGenerated: true,
        })
        fallbackSent = true
      } catch (sendErr) {
        console.error('[ai auto-reply] failed to send fallback message:', sendErr)
      }

      if (!config.handoffAgentId) {
        await notifyAiHandoff(db, {
          accountId,
          recipientUserId:
            (typeof partnerAcct?.owner_user_id === 'string' &&
              partnerAcct.owner_user_id) ||
            configOwnerUserId,
          conversationId,
          contactId,
          messages,
          isPortuguese,
          reason: 'outage',
        })
      }

      void logPlatformEvent(db, {
        action: 'ai.auto_reply.fallback_handoff',
        targetType: 'conversation',
        targetId: conversationId,
        actorEmail: 'ai:auto-reply',
        metadata: {
          account_id: accountId,
          external_merchant_id: partnerAcct?.external_merchant_id ?? null,
          fallback_sent: fallbackSent,
        },
      })

      if (partnerAcct?.partner_source) {
        try {
          await emitPartnerWebhook(db, {
            partnerSource: partnerAcct.partner_source,
            accountId,
            eventType: 'service.incident',
            data: {
              reason: 'ai_fallback_handoff',
              external_merchant_id: partnerAcct.external_merchant_id,
              conversation_id: conversationId,
              fallback_sent: fallbackSent,
            },
          })
        } catch (whErr) {
          console.warn('[ai auto-reply] incident webhook skipped:', whErr)
        }
      }
      return
    }

    const { text, handoff, usage } = replyResult

    // Record token spend on the account's BYO key. Fire-and-forget so it
    // never adds latency to the customer-facing send: `logAiUsage`
    // swallows its own errors, so the floating promise can't reject.
    // Logged regardless of handoff — the provider call happened either
    // way.
    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    })

    if (handoff || !text) {
      // The model can't (or shouldn't) answer — stop auto-replying on
      // this thread and hand it to a human. We (a) pause the bot here
      // (sticky until re-enabled), (b) route the conversation to the
      // configured handoff agent — null leaves it in the shared queue —
      // and (c) leave a short internal note so whoever picks it up has
      // context. Assigning fires the `on_conversation_assigned` trigger,
      // which notifies the agent.
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      })
      await db
        .from('conversations')
        .update({ ai_autoreply_disabled: true, ai_handoff_summary: summary })
        .eq('id', conversationId)
      // Only set the assignee when a target is configured AND the thread
      // isn't already owned — never stomp an existing human assignment.
      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      } else {
        await notifyAiHandoff(db, {
          accountId,
          recipientUserId:
            (typeof partnerAcct?.owner_user_id === 'string' &&
              partnerAcct.owner_user_id) ||
            configOwnerUserId,
          conversationId,
          contactId,
          messages,
          isPortuguese,
          reason: 'handoff',
        })
      }
      return
    }

    if (
      inboundMessageId &&
      (await hasNewerInbound(db, conversationId, inboundMessageId))
    ) {
      return
    }

    // Atomically claim a reply slot: the cap check + increment happen in
    // one UPDATE, so concurrent inbounds can never overshoot the cap. If
    // another inbound just took the last slot, `claimed` is false and we
    // skip the send. (We consume a slot slightly before the send lands —
    // fail-safe: under-reply rather than over-reply.)
    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: effectiveMaxReplies,
      },
    )
    if (claimErr) {
      // A real error here (vs. losing the cap race) is almost always a
      // deploy issue — e.g. `claim_ai_reply_slot` not EXECUTE-able by the
      // service role, or the migration not applied. Log it loudly: a
      // silent return makes "auto-reply never fires" undiagnosable.
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return
    }
    if (claimed !== true) return

    await engineSendText({
      accountId,
      userId: configOwnerUserId,
      conversationId,
      contactId,
      text,
      aiGenerated: true,
    })

    // BALLX Rifa 2.7.2: deliver pending result notices verbatim right AFTER
    // the normal reply (free inside the 24h session window), then mark seen.
    if (raffleResolved && raffleDefaultLoja && contactPhone) {
      try {
        const notices = await fetchPendingRaffleNotices(
          raffleResolved.cfg,
          raffleDefaultLoja,
          contactPhone,
        )
        const deliveredIds: number[] = []
        for (const notice of notices) {
          await engineSendText({
            accountId,
            userId: configOwnerUserId,
            conversationId,
            contactId,
            text: notice.texto,
            aiGenerated: true,
          })
          deliveredIds.push(notice.aviso)
        }
        if (deliveredIds.length > 0) {
          await markRaffleNoticesSeen(
            raffleResolved.cfg,
            raffleDefaultLoja,
            contactPhone,
            deliveredIds,
          )
          void logPlatformEvent(db, {
            action: 'partner.raffle.notice_delivered',
            targetType: 'conversation',
            targetId: conversationId,
            actorEmail: `partner:${partnerAcct?.partner_source ?? 'ballx'}`,
            metadata: {
              account_id: accountId,
              external_merchant_id: partnerAcct?.external_merchant_id ?? null,
              aviso_ids: deliveredIds,
            },
          })
        }
      } catch (noticeErr) {
        console.warn('[ai auto-reply] raffle notices skipped:', noticeErr)
      }
    }
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err)
  }
}

async function hasNewerInbound(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  inboundMessageId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from('messages')
    .select('message_id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error || !data || data.length === 0) return false
  return data[0].message_id !== inboundMessageId
}

/**
 * Best-effort in-app notification for AI handoffs when no specific
 * `handoffAgentId` assignment triggers the DB trigger automatically.
 * Uses `type: 'conversation_assigned'` to satisfy the existing
 * `notifications_type_check` constraint without requiring a migration.
 */
async function notifyAiHandoff(
  db: ReturnType<typeof supabaseAdmin>,
  args: {
    accountId: string
    recipientUserId: string
    conversationId: string
    contactId: string
    messages: { role: 'user' | 'assistant'; content: string }[]
    isPortuguese: boolean
    reason: 'outage' | 'handoff'
  },
): Promise<void> {
  try {
    let contactLabel = args.isPortuguese ? 'Cliente' : 'Customer'
    try {
      const { data: contact } = await db
        .from('contacts')
        .select('name, phone')
        .eq('id', args.contactId)
        .eq('account_id', args.accountId)
        .maybeSingle()
      const candidate =
        (typeof contact?.name === 'string' && contact.name.trim()) ||
        (typeof contact?.phone === 'string' && contact.phone.trim()) ||
        ''
      if (candidate) contactLabel = candidate
    } catch {
      // Contact lookup is purely cosmetic for the notification body.
    }

    const lastCustomer = [...args.messages]
      .reverse()
      .find((m) => m.role === 'user' && m.content.trim())
    const snippet = lastCustomer
      ? lastCustomer.content.trim().replace(/\s+/g, ' ').slice(0, 120)
      : ''

    const title =
      args.reason === 'outage'
        ? args.isPortuguese
          ? 'IA indisponível — atendimento humano necessário'
          : 'AI handoff — human reply needed'
        : args.isPortuguese
          ? 'Conversa transferida pela IA'
          : 'AI handed off conversation'

    const suffix =
      args.reason === 'outage'
        ? args.isPortuguese
          ? ' (mensagem de aviso enviada ao cliente)'
          : ' (fallback message sent to customer)'
        : ''

    const body = snippet
      ? `${contactLabel}: "${snippet}"${suffix}`
      : `${contactLabel}${suffix}`

    const { error } = await db.from('notifications').insert({
      account_id: args.accountId,
      user_id: args.recipientUserId,
      type: 'conversation_assigned',
      conversation_id: args.conversationId,
      contact_id: args.contactId,
      actor_user_id: null,
      title,
      body,
    })
    if (error) {
      console.warn('[ai auto-reply] handoff notification insert failed:', error)
    }
  } catch (notifyErr) {
    console.warn('[ai auto-reply] handoff notification skipped:', notifyErr)
  }
}

/**
 * Best-effort "typing…" for the inbound we're about to answer. Swallows
 * every failure (no WhatsApp config, bad token, Meta 4xx) with a warning
 * — the indicator is cosmetic, the reply is not.
 */
async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  inboundMessageId: string,
): Promise<void> {
  try {
    const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
      db,
      accountId,
    )
    await sendTypingIndicator({
      phoneNumberId,
      accessToken,
      messageId: inboundMessageId,
    })
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}
