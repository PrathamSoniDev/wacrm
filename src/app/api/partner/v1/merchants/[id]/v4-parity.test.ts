import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  authenticatePartnerRequest: vi.fn(),
  resolvePartnerAccount: vi.fn(),
  sendMessageToConversation: vi.fn(),
  resolveAuditUserId: vi.fn(),
  db: null as unknown,
}))

vi.mock('@/lib/partner/auth', () => ({
  authenticatePartnerRequest: h.authenticatePartnerRequest,
  resolvePartnerAccount: h.resolvePartnerAccount,
  PLATFORM_MANAGED_KEY_MARKER: '__PLATFORM_MANAGED__',
}))

vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => h.db,
}))

vi.mock('@/lib/whatsapp/send-message', () => ({
  sendMessageToConversation: h.sendMessageToConversation,
  SendMessageError: class SendMessageError extends Error {
    code: string
    status: number
    constructor(code: string, message: string, status: number) {
      super(message)
      this.code = code
      this.status = status
    }
  },
}))

vi.mock('@/lib/api/v1/contacts', () => ({
  resolveAuditUserId: h.resolveAuditUserId,
  CONTACT_SELECT: '*',
  serializeContact: (r: Record<string, unknown>) => r,
  findOrCreateContact: vi.fn(),
  setContactTags: vi.fn(),
  ContactError: class ContactError extends Error {
    status = 400
  },
}))

import { GET as listConvsGet } from './conversations/route'
import { PATCH as aiConfigPatch } from './ai-config/route'
import { POST as sendMsgPost } from './conversations/[conversationId]/messages/route'
import { PATCH as updateConvPatch } from './conversations/[conversationId]/route'
import { POST as createDealPost } from './deals/route'

describe('Partner API v4 Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.authenticatePartnerRequest.mockReturnValue({
      ok: true,
      partnerSource: 'ballx',
    })
    h.resolvePartnerAccount.mockResolvedValue({
      id: 'acct-1',
      owner_user_id: 'owner-1',
      partner_status: 'active',
    })
    h.resolveAuditUserId.mockResolvedValue('owner-1')
    h.sendMessageToConversation.mockResolvedValue({
      messageId: 'msg-1',
      whatsappMessageId: 'wamid-1',
    })
  })

  it('blocks free-text reply when 24h window is closed (422)', async () => {
    const expiredIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString()
    h.db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'conv-1', last_inbound_at: expiredIso },
              }),
            }),
          }),
        }),
      }),
    }

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_type: 'text', text: 'Hello again' }),
    })
    const res = await sendMsgPost(req, {
      params: Promise.resolve({ id: 'wp-1', conversationId: 'conv-1' }),
    })
    expect(res.status).toBe(422)
    const json = (await res.json()) as { code: string }
    expect(json.code).toBe('window_24h_closed')
    expect(h.sendMessageToConversation).not.toHaveBeenCalled()
  })

  it('allows approved template message even when 24h window is closed (201)', async () => {
    const expiredIso = new Date(Date.now() - 72 * 3600 * 1000).toISOString()
    h.db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'conv-1', last_inbound_at: expiredIso },
              }),
            }),
          }),
        }),
      }),
    }

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message_type: 'template',
        template_name: 'reengage_offer',
        template_language: 'pt_BR',
        template_params: ['Maria'],
      }),
    })
    const res = await sendMsgPost(req, {
      params: Promise.resolve({ id: 'wp-1', conversationId: 'conv-1' }),
    })
    expect(res.status).toBe(201)
    expect(h.sendMessageToConversation).toHaveBeenCalledWith(
      h.db,
      'acct-1',
      expect.objectContaining({
        messageType: 'template',
        templateName: 'reengage_offer',
        templateLanguage: 'pt_BR',
        templateParams: ['Maria'],
      }),
    )
  })

  it('rejects invalid conversation status on PATCH (400)', async () => {
    h.db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'conv-1' } }),
            }),
          }),
        }),
      }),
    }
    const req = new Request('https://example.com', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'bogus_status' }),
    })
    const res = await updateConvPatch(req, {
      params: Promise.resolve({ id: 'wp-1', conversationId: 'conv-1' }),
    })
    expect(res.status).toBe(400)
  })

  it('rejects deal creation when pipeline/stage does not belong to account (400)', async () => {
    h.db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }),
    }
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Enterprise Deal',
        pipeline_id: 'other-pipe',
        stage_id: 'other-stage',
        value: 5000,
      }),
    })
    const res = await createDealPost(req, {
      params: Promise.resolve({ id: 'wp-1' }),
    })
    expect(res.status).toBe(400)
  })

  it('loads conversation messages without filtering non-existent messages.account_id', async () => {
    const msgEqCalls: Array<[string, unknown]> = []
    h.db = {
      from: (table: string) => {
        if (table === 'conversations') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 'conv-87',
                      last_inbound_at: new Date().toISOString(),
                    },
                  }),
                }),
              }),
            }),
          }
        }
        if (table === 'messages') {
          return {
            select: () => ({
              eq: (col: string, val: unknown) => {
                msgEqCalls.push([col, val])
                return {
                  order: () => ({
                    limit: async () => ({
                      data: [
                        { id: 'm2', sender_type: 'agent', content_text: 'ola' },
                        { id: 'm1', sender_type: 'customer', content_text: 'Ola' },
                      ],
                      error: null,
                    }),
                  }),
                }
              },
            }),
          }
        }
        throw new Error(`Unexpected table ${table}`)
      },
    }

    const req = new Request(
      'https://example.com/api/partner/v1/merchants/wp-87/conversations?conversation_id=conv-87',
    )
    const res = await listConvsGet(req, {
      params: Promise.resolve({ id: 'wp-87' }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { messages: Array<{ content_text: string }> }
    expect(body.messages.map((m) => m.content_text)).toEqual(['Ola', 'ola'])
    expect(msgEqCalls).toEqual([['conversation_id', 'conv-87']])
  })

  it('upserts missing ai_configs on PATCH using created_by, clamps legacy column to 20, and stores true override', async () => {
    let capturedUpsert: Record<string, unknown> | null = null
    let capturedAccountUpdate: Record<string, unknown> | null = null
    h.db = {
      from: (table: string) => {
        if (table === 'accounts') {
          return {
            update: (payload: Record<string, unknown>) => {
              capturedAccountUpdate = payload
              return { eq: async () => ({ error: null }) }
            },
          }
        }
        if (table !== 'ai_configs') throw new Error(`Unexpected table ${table}`)
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
          upsert: (payload: Record<string, unknown>) => {
            capturedUpsert = payload
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    provider: payload.provider,
                    model: payload.model,
                    system_prompt: payload.system_prompt,
                    is_active: payload.is_active,
                    auto_reply_enabled: payload.auto_reply_enabled,
                    auto_reply_max_per_conversation: payload.auto_reply_max_per_conversation,
                    updated_at: '2026-12-26T00:00:00.000Z',
                  },
                  error: null,
                }),
              }),
            }
          },
        }
      },
    }

    const req = new Request('https://example.com', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_prompt: 'Seja educado.',
        auto_reply_enabled: true,
        auto_reply_max_per_conversation: 99,
      }),
    })
    const res = await aiConfigPatch(req, {
      params: Promise.resolve({ id: 'wp-87' }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.auto_reply_max_per_conversation).toBe(99)
    expect(capturedUpsert).toMatchObject({
      account_id: 'acct-1',
      created_by: 'owner-1',
      provider: 'gemini',
      api_key: '__PLATFORM_MANAGED__',
      auto_reply_max_per_conversation: 20,
    })
    expect(capturedUpsert).not.toHaveProperty('user_id')
    expect(
      ((capturedAccountUpdate as { partner_config?: Record<string, unknown> } | null)?.partner_config ?? {})
        .ai_auto_reply_max_override,
    ).toBe(99)
  })
})
