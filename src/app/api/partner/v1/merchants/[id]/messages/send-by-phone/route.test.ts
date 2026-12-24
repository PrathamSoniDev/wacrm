import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.fn()
const resolveAccountMock = vi.fn()
const resolveAuditUserIdMock = vi.fn()
const sendMessageMock = vi.fn()

let contactRow: { id: string; phone: string } | null = null
let convRow: { id: string; last_inbound_at: string | null } | null = null

const fakeDb = {
  from: (table: string) => {
    if (table === 'contacts') {
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: contactRow, error: null }),
              }),
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: 'c-new' }, error: null }),
          }),
        }),
      }
    }
    if (table === 'conversations') {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: convRow, error: null }),
                }),
              }),
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: 'conv-new', last_inbound_at: null }, error: null }),
          }),
        }),
      }
    }
    return {}
  },
}

vi.mock('@/lib/ai/admin-client', () => ({ supabaseAdmin: () => fakeDb }))
vi.mock('@/lib/partner/auth', () => ({
  authenticatePartnerRequest: (...args: unknown[]) => authMock(...args),
  resolvePartnerAccount: (...args: unknown[]) => resolveAccountMock(...args),
}))
vi.mock('@/lib/api/v1/contacts', () => ({
  resolveAuditUserId: (...args: unknown[]) => resolveAuditUserIdMock(...args),
}))
vi.mock('@/lib/whatsapp/send-message', () => ({
  sendMessageToConversation: (...args: unknown[]) => sendMessageMock(...args),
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

import { POST } from './route'

function makeReq(body: Record<string, unknown>) {
  return new Request('https://watbot.test/api/partner/v1/merchants/ballx-store-main/messages/send-by-phone', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/partner/v1/merchants/[id]/messages/send-by-phone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authMock.mockReturnValue({ ok: true, partnerSource: 'ballx' })
    resolveAccountMock.mockResolvedValue({
      id: 'acct-1',
      partner_status: 'active',
    })
    resolveAuditUserIdMock.mockResolvedValue('user-1')
    sendMessageMock.mockResolvedValue({
      messageId: 'msg-1',
      whatsappMessageId: 'wamid.123',
    })
    contactRow = { id: 'c-1', phone: '5511999998888' }
    convRow = null
  })

  it('sends approved Meta template when 24h window is closed', async () => {
    convRow = {
      id: 'conv-1',
      last_inbound_at: new Date(Date.now() - 48 * 3600_000).toISOString(),
    }

    const res = await POST(
      makeReq({
        phone: '5511999998888',
        message: 'Texto livre',
        template: 'ballx_cobranca_renovacao',
        language: 'pt_BR',
        params: ['João', 'Pro', '30/01/2027', 'https://ballx.store/pagar'],
      }),
      { params: Promise.resolve({ id: 'ballx-store-main' }) },
    )

    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.sent_via).toBe('template')
    expect(sendMessageMock).toHaveBeenCalledWith(
      fakeDb,
      'acct-1',
      expect.objectContaining({
        conversationId: 'conv-1',
        messageType: 'template',
        templateName: 'ballx_cobranca_renovacao',
        templateLanguage: 'pt_BR',
        templateParams: ['João', 'Pro', '30/01/2027', 'https://ballx.store/pagar'],
      }),
    )
  })

  it('sends plain text when 24h window is open', async () => {
    convRow = {
      id: 'conv-1',
      last_inbound_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    }

    const res = await POST(
      makeReq({
        phone: '5511999998888',
        message: 'Olá João, sua renovação está disponível!',
        template: 'ballx_cobranca_renovacao',
        language: 'pt_BR',
      }),
      { params: Promise.resolve({ id: 'ballx-store-main' }) },
    )

    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.sent_via).toBe('text')
    expect(sendMessageMock).toHaveBeenCalledWith(
      fakeDb,
      'acct-1',
      expect.objectContaining({
        conversationId: 'conv-1',
        messageType: 'text',
        contentText: 'Olá João, sua renovação está disponível!',
      }),
    )
  })

  it('returns 409 window_closed when 24h window is closed and no template is supplied', async () => {
    convRow = { id: 'conv-1', last_inbound_at: null }

    const res = await POST(
      makeReq({
        phone: '5511999998888',
        message: 'Só texto',
      }),
      { params: Promise.resolve({ id: 'ballx-store-main' }) },
    )

    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json.code).toBe('window_closed')
    expect(sendMessageMock).not.toHaveBeenCalled()
  })
})
