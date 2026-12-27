import { describe, it, expect } from 'vitest'
import { AiError } from './types'
import { formatUserFriendlyAiError } from './user-errors'

function assertNoRawLeak(message: string) {
  expect(message).not.toMatch(/gemini/i)
  expect(message).not.toMatch(/openai/i)
  expect(message).not.toMatch(/\b(400|401|403|404|429|500|502|503|504)\b/)
  expect(message).not.toMatch(/api error/i)
  expect(message).not.toMatch(/https?:\/\//i)
}

describe('formatUserFriendlyAiError', () => {
  it('maps Gemini 503 provider_error into friendly PT/EN messages without raw details', () => {
    const raw = new AiError(
      'Gemini API error (503): This model is currently experiencing high demand. Please visit https://aistudio.google.com',
      { code: 'provider_error', status: 502 },
    )

    const pt = formatUserFriendlyAiError(raw, 'pt')
    expect(pt.status).toBe(503)
    expect(pt.code).toBe('provider_error')
    expect(pt.message).toContain('temporariamente indisponível')
    assertNoRawLeak(pt.message)

    const en = formatUserFriendlyAiError(raw, 'en')
    expect(en.status).toBe(503)
    expect(en.code).toBe('provider_error')
    expect(en.message).toContain('temporarily unavailable')
    assertNoRawLeak(en.message)
  })

  it('maps invalid_key, key_decrypt_failed, rate_limited, timeout, and empty_response cleanly', () => {
    const cases = [
      {
        err: new AiError('Gemini API error (400): API_KEY_INVALID', {
          code: 'invalid_key',
          status: 401,
        }),
        status: 401,
        code: 'invalid_key',
      },
      {
        err: new AiError('Decrypt failed', {
          code: 'key_decrypt_failed',
          status: 400,
        }),
        status: 400,
        code: 'key_decrypt_failed',
      },
      {
        err: new AiError('Gemini rate limit (429): quota exceeded', {
          code: 'rate_limited',
          status: 502,
        }),
        status: 503,
        code: 'rate_limited',
      },
      {
        err: new AiError('Request timed out after 15000ms', {
          code: 'timeout',
          status: 504,
        }),
        status: 504,
        code: 'timeout',
      },
      {
        err: new AiError('Gemini returned an empty response (404)', {
          code: 'empty_response',
          status: 502,
        }),
        status: 503,
        code: 'empty_response',
      },
    ]

    for (const c of cases) {
      const pt = formatUserFriendlyAiError(c.err, 'pt')
      const en = formatUserFriendlyAiError(c.err, 'en')
      expect(pt.status).toBe(c.status)
      expect(pt.code).toBe(c.code)
      expect(en.status).toBe(c.status)
      expect(en.code).toBe(c.code)
      assertNoRawLeak(pt.message)
      assertNoRawLeak(en.message)
    }
  })

  it('handles unknown non-AiError exceptions without leaking error messages', () => {
    const err = new Error('Gemini 503 stack https://generativelanguage.googleapis.com')
    const pt = formatUserFriendlyAiError(err, 'pt')
    const en = formatUserFriendlyAiError(err, 'en')
    expect(pt.status).toBe(503)
    expect(pt.code).toBe('ai_unavailable')
    assertNoRawLeak(pt.message)
    assertNoRawLeak(en.message)
  })
})
