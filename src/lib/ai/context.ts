import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage } from './types'
import { aiContextMessageLimit } from './defaults'

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot'
  content_type?: string | null
  content_text: string | null
}

/**
 * Fetch the last N messages of a conversation and map them to the
 * provider-neutral chat shape. Customer messages become `user`; agent
 * and bot messages become `assistant`. Includes WhatsApp location pins
 * (`content_type = 'location'`) by default so the AI can read lat/lng.
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit: number = aiContextMessageLimit(),
  opts?: { includeLocation?: boolean },
): Promise<ChatMessage[]> {
  const includeLocation = opts?.includeLocation !== false
  const baseQuery = db
    .from('messages')
    .select('sender_type, content_type, content_text')
    .eq('conversation_id', conversationId)

  const filteredQuery = includeLocation
    ? baseQuery.in('content_type', ['text', 'location'])
    : baseQuery.eq('content_type', 'text')

  const { data, error } = await filteredQuery
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const rows = ((data ?? []) as DbMessage[]).reverse()
  return rows
    .filter((m) => m.content_text && m.content_text.trim())
    .map((m) => {
      const trimmed = m.content_text!.trim()
      const content =
        m.content_type === 'location'
          ? `[WhatsApp Location Pin: ${trimmed}]`
          : trimmed
      return {
        role: m.sender_type === 'customer' ? 'user' : 'assistant',
        content,
      }
    })
}
