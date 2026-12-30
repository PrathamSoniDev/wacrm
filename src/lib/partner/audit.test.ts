import { describe, expect, it, vi } from 'vitest'
import { logPartnerAuditEvent, sanitizeAuditMetadata } from './audit'

describe('sanitizeAuditMetadata', () => {
  it('redacts sensitive keys recursively and truncates oversized strings', () => {
    const longText = 'a'.repeat(700)
    const cleaned = sanitizeAuditMetadata({
      plan: 'pro',
      api_key: 'super-secret',
      total_tokens: 1549,
      prompt_tokens: 1200,
      completion_tokens: 349,
      tokens_used: 1549,
      nested: {
        accessToken: 'tok_123',
        webhook_secret: 'whsec_abc',
        passwordHash: 'hash',
        authorization: 'Bearer xyz',
        signature: 'sig_999',
        safe_field: 'ok',
      },
      note: longText,
    })

    expect(cleaned.plan).toBe('pro')
    expect(cleaned.api_key).toBe('[REDACTED]')
    expect(cleaned.total_tokens).toBe(1549)
    expect(cleaned.prompt_tokens).toBe(1200)
    expect(cleaned.completion_tokens).toBe(349)
    expect(cleaned.tokens_used).toBe(1549)
    expect(cleaned.nested).toEqual({
      accessToken: '[REDACTED]',
      webhook_secret: '[REDACTED]',
      passwordHash: '[REDACTED]',
      authorization: '[REDACTED]',
      signature: '[REDACTED]',
      safe_field: 'ok',
    })
    expect(String(cleaned.note).length).toBeLessThan(510)
    expect(String(cleaned.note).endsWith('…')).toBe(true)
  })
})

describe('logPartnerAuditEvent', () => {
  it('normalizes action prefix and inserts redacted payload', async () => {
    const insert = vi.fn(async (_row: unknown) => ({ error: null }))
    const db = { from: vi.fn(() => ({ insert })) }

    await logPartnerAuditEvent(db, {
      partnerSource: 'ballx',
      action: 'whatsapp.updated',
      externalMerchantId: 'wp-87',
      accountId: 'acct-87',
      method: 'POST',
      path: '/api/partner/v1/merchants/wp-87/whatsapp',
      statusCode: 200,
      summary: 'Connected WhatsApp number',
      metadata: { display_phone: '+5519999999999', access_token: 'secret-tok' },
    })

    expect(db.from).toHaveBeenCalledWith('platform_activity_logs')
    expect(insert).toHaveBeenCalledTimes(1)
    const inserted = insert.mock.calls[0][0] as unknown as Record<string, unknown>
    expect(inserted).toMatchObject({
      admin_user_id: null,
      admin_email: 'partner:ballx',
      action: 'partner.whatsapp.updated',
      target_type: 'partner_merchant',
      target_id: 'wp-87',
    })
    expect((inserted.metadata as Record<string, unknown>).access_token).toBe('[REDACTED]')
    expect((inserted.metadata as Record<string, unknown>).display_phone).toBe('+5519999999999')
  })

  it('never throws when DB insert fails or mock is incomplete', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failingDb = {
      from: () => ({
        insert: async () => {
          throw new Error('DB down')
        },
      }),
    }
    await expect(
      logPartnerAuditEvent(failingDb, {
        partnerSource: 'ballx',
        action: 'partner.plan_updated',
      }),
    ).resolves.toBeUndefined()

    await expect(
      logPartnerAuditEvent({}, { partnerSource: 'ballx', action: 'test' }),
    ).resolves.toBeUndefined()
    warn.mockRestore()
  })
})
