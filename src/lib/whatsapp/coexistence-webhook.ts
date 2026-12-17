import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizePhone } from './phone-utils'

export type CoexistenceWebhookField =
  | 'smb_message_echoes'
  | 'smb_app_state_sync'
  | 'history'

const COEXISTENCE_FIELDS = new Set<string>([
  'smb_message_echoes',
  'smb_app_state_sync',
  'history',
])

export function isCoexistenceWebhookField(
  field: string | undefined | null,
): field is CoexistenceWebhookField {
  return typeof field === 'string' && COEXISTENCE_FIELDS.has(field)
}

interface EchoMessage {
  id?: string
  from?: string
  to?: string
  timestamp?: string
  type?: string
  text?: { body?: string }
  image?: { caption?: string }
  video?: { caption?: string }
  document?: { filename?: string; caption?: string }
}

interface StateSyncContactItem {
  type?: string
  action?: string
  contact?: {
    full_name?: string
    first_name?: string
    phone_number?: string
  }
}

interface HistoryThreadMessage {
  id?: string
  from?: string
  to?: string
  timestamp?: string
  type?: string
  text?: { body?: string }
  history_context?: { from_me?: boolean }
}

interface CoexistenceValueShape {
  metadata?: {
    phone_number_id?: string
    display_phone_number?: string
  }
  message_echoes?: EchoMessage[]
  state_sync?: StateSyncContactItem[]
  history?: Array<{
    threads?: Array<{
      id?: string
      messages?: HistoryThreadMessage[]
    }>
  }>
}

function extractEchoContent(msg: EchoMessage): {
  contentType: string
  contentText: string
} {
  const type = msg.type ?? 'text'
  if (type === 'text') {
    return { contentType: 'text', contentText: msg.text?.body ?? '' }
  }
  if (type === 'image') {
    return {
      contentType: 'image',
      contentText: msg.image?.caption ?? '[Image sent from WhatsApp Business App]',
    }
  }
  if (type === 'video') {
    return {
      contentType: 'video',
      contentText: msg.video?.caption ?? '[Video sent from WhatsApp Business App]',
    }
  }
  if (type === 'document') {
    return {
      contentType: 'document',
      contentText:
        msg.document?.caption ??
        msg.document?.filename ??
        '[Document sent from WhatsApp Business App]',
    }
  }
  return {
    contentType: 'text',
    contentText: msg.text?.body ?? `[${type} sent from WhatsApp Business App]`,
  }
}

function toIsoTimestamp(raw: string | undefined): string {
  const sec = raw ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(sec)
    ? new Date(sec * 1000).toISOString()
    : new Date().toISOString()
}

async function resolveWorkspaceByWebhookMeta(
  db: SupabaseClient,
  phoneNumberId?: string,
  wabaId?: string,
): Promise<{ accountId: string; userId: string } | null> {
  if (phoneNumberId) {
    const { data } = await db
      .from('whatsapp_config')
      .select('account_id, user_id')
      .eq('phone_number_id', phoneNumberId)
      .limit(2)
    if (data && data.length === 1) {
      return {
        accountId: data[0].account_id as string,
        userId: data[0].user_id as string,
      }
    }
  }

  if (wabaId) {
    const { data } = await db
      .from('whatsapp_config')
      .select('account_id, user_id')
      .eq('waba_id', wabaId)
      .limit(2)
    if (data && data.length === 1) {
      return {
        accountId: data[0].account_id as string,
        userId: data[0].user_id as string,
      }
    }
  }

  return null
}

async function ensureContactAndConversation(
  db: SupabaseClient,
  args: {
    accountId: string
    userId: string
    rawPhone: string
    displayName?: string
  },
): Promise<{ contactId: string; conversationId: string } | null> {
  const normalized = normalizePhone(args.rawPhone)
  if (!normalized) return null

  const { data: existingContact } = await db
    .from('contacts')
    .select('id, name')
    .eq('account_id', args.accountId)
    .eq('phone_normalized', normalized)
    .maybeSingle()

  let contactId = existingContact?.id as string | undefined

  if (!contactId) {
    const { data: insertedContact, error: insertErr } = await db
      .from('contacts')
      .upsert(
        {
          account_id: args.accountId,
          user_id: args.userId,
          phone: normalized,
          name: args.displayName?.trim() || normalized,
        },
        { onConflict: 'account_id,phone_normalized', ignoreDuplicates: true },
      )
      .select('id')
      .maybeSingle()

    if (insertErr) return null
    contactId = insertedContact?.id as string | undefined

    if (!contactId) {
      const { data: retryContact } = await db
        .from('contacts')
        .select('id')
        .eq('account_id', args.accountId)
        .eq('phone_normalized', normalized)
        .maybeSingle()
      contactId = retryContact?.id as string | undefined
    }
  }

  if (!contactId) return null

  const { data: existingConv } = await db
    .from('conversations')
    .select('id')
    .eq('account_id', args.accountId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let conversationId = existingConv?.id as string | undefined
  if (!conversationId) {
    const { data: createdConv } = await db
      .from('conversations')
      .insert({
        account_id: args.accountId,
        user_id: args.userId,
        contact_id: contactId,
        status: 'open',
      })
      .select('id')
      .single()
    conversationId = createdConv?.id as string | undefined
  }

  if (!conversationId) return null
  return { contactId, conversationId }
}

/**
 * Process Meta WhatsApp Coexistence webhooks so merchants keeping the
 * WhatsApp Business mobile app active stay completely in sync inside WatBot:
 *   - `smb_message_echoes`: mirrors phone-sent replies as outbound `agent` messages
 *     and pauses AI auto-reply on that thread so the bot never talks over the human.
 *   - `smb_app_state_sync`: imports/updates contacts from the WhatsApp Business app.
 *   - `history`: imports initial historical thread messages during Coexistence onboarding.
 */
export async function handleCoexistenceWebhookChange(
  args: {
    field: CoexistenceWebhookField
    value: unknown
    wabaId?: string
  },
  db: SupabaseClient,
): Promise<{ processed: number }> {
  const value = (args.value ?? {}) as CoexistenceValueShape
  const workspace = await resolveWorkspaceByWebhookMeta(
    db,
    value.metadata?.phone_number_id,
    args.wabaId,
  )
  if (!workspace) return { processed: 0 }

  let processed = 0

  try {
    if (args.field === 'smb_message_echoes') {
      for (const echo of value.message_echoes ?? []) {
        if (!echo.to || !echo.id) continue
        const pair = await ensureContactAndConversation(db, {
          accountId: workspace.accountId,
          userId: workspace.userId,
          rawPhone: echo.to,
        })
        if (!pair) continue

        const { contentType, contentText } = extractEchoContent(echo)
        const sentAt = toIsoTimestamp(echo.timestamp)

        const { data: inserted } = await db
          .from('messages')
          .upsert(
            {
              conversation_id: pair.conversationId,
              sender_type: 'agent',
              sender_id: workspace.userId,
              content_type: contentType,
              content_text: contentText,
              message_id: echo.id,
              status: 'sent',
              ai_generated: false,
              created_at: sentAt,
            },
            { onConflict: 'conversation_id,message_id', ignoreDuplicates: true },
          )
          .select('id')

        if (inserted && inserted.length > 0) {
          processed += 1
          await db
            .from('conversations')
            .update({
              last_message_text: contentText || `[${contentType}]`,
              last_message_at: sentAt,
              last_reply_at: sentAt,
              ai_autoreply_disabled: true,
              updated_at: new Date().toISOString(),
            })
            .eq('id', pair.conversationId)
            .eq('account_id', workspace.accountId)
        }
      }
      return { processed }
    }

    if (args.field === 'smb_app_state_sync') {
      for (const item of value.state_sync ?? []) {
        const rawPhone = item.contact?.phone_number
        if (!rawPhone || item.action === 'remove') continue
        const normalized = normalizePhone(rawPhone)
        if (!normalized) continue

        const { error } = await db.from('contacts').upsert(
          {
            account_id: workspace.accountId,
            user_id: workspace.userId,
            phone: normalized,
            name:
              item.contact?.full_name?.trim() ||
              item.contact?.first_name?.trim() ||
              normalized,
          },
          { onConflict: 'account_id,phone_normalized', ignoreDuplicates: true },
        )
        if (!error) processed += 1
      }
      return { processed }
    }

    if (args.field === 'history') {
      for (const chunk of value.history ?? []) {
        for (const thread of chunk.threads ?? []) {
          const customerPhone = thread.id
          if (!customerPhone) continue
          const pair = await ensureContactAndConversation(db, {
            accountId: workspace.accountId,
            userId: workspace.userId,
            rawPhone: customerPhone,
          })
          if (!pair) continue

          for (const msg of thread.messages ?? []) {
            if (!msg.id) continue
            const fromMe = msg.history_context?.from_me === true
            const textBody = msg.text?.body ?? `[${msg.type ?? 'text'}]`
            const { error } = await db.from('messages').upsert(
              {
                conversation_id: pair.conversationId,
                sender_type: fromMe ? 'agent' : 'customer',
                content_type: msg.type === 'text' ? 'text' : 'text',
                content_text: textBody,
                message_id: msg.id,
                status: fromMe ? 'sent' : 'delivered',
                ai_generated: false,
                created_at: toIsoTimestamp(msg.timestamp),
              },
              {
                onConflict: 'conversation_id,message_id',
                ignoreDuplicates: true,
              },
            )
            if (!error) processed += 1
          }
        }
      }
      return { processed }
    }
  } catch (err) {
    console.warn('[coexistence-webhook] handler failed safely:', err)
  }

  return { processed }
}
