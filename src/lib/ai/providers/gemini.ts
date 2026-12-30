import {
  AiError,
  type AiUsage,
  type ChatMessage,
  type GeminiToolRuntime,
  type ProviderResult,
} from '../types'
import { MAX_OUTPUT_TOKENS, buildGeminiFallbackChain } from '../defaults'
import {
  mergeConsecutive,
  normalizeUsage,
  toNetworkError,
  type ProviderArgs,
} from './shared'
import { getT } from '@/lib/i18n/translate'

const t = getT('LibErrors')

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

interface GeminiPart {
  text?: string
  thought?: boolean
  thoughtSignature?: string
  functionCall?: {
    name: string
    args?: Record<string, unknown>
  }
  functionResponse?: {
    name: string
    response: Record<string, unknown>
  }
}

interface GeminiContent {
  role: 'user' | 'model'
  parts: GeminiPart[]
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: GeminiPart[]
    }
  }[]
  usageMetadata?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
    totalTokenCount?: number
  }
}

interface GeminiErrorBody {
  error?: {
    message?: string
    details?: { reason?: string }[]
  }
}

/**
 * Gemini's generateContent API expects alternating turns starting with
 * `user`, with assistant turns mapped to `model`. Merge consecutive turns
 * and drop leading `assistant` greetings so every payload starts cleanly
 * on the customer.
 */
function normalizeForGemini(messages: ChatMessage[]): GeminiContent[] {
  const merged = mergeConsecutive(messages)
  while (merged.length > 0 && merged[0].role === 'assistant') {
    merged.shift()
  }
  if (merged.length === 0) {
    return [{ role: 'user', parts: [{ text: '(The customer has not sent a message yet.)' }] }]
  }
  return merged.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))
}

class GeminiAttemptError extends Error {
  constructor(
    readonly aiError: AiError,
    readonly retryable: boolean,
  ) {
    super(aiError.message)
  }
}

const RETRYABLE_ERROR_CODES = new Set([
  'rate_limited',
  'timeout',
  'network_error',
  'empty_response',
])

const FALLBACK_BACKOFF_MS = [500, 300, 400, 500, 600] as const

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0 || process.env.VITEST || process.env.NODE_ENV === 'test') {
    return Promise.resolve()
  }
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Gemini returns invalid-key errors as HTTP 400 (`API_KEY_INVALID`) as well
 * as 401/403 depending on the restriction type. Map all invalid-key errors
 * to `invalid_key` (status 401) so the Settings "Test key" flow matches
 * OpenAI and Anthropic.
 */
async function geminiHttpError(res: Response): Promise<GeminiAttemptError> {
  let detail = ''
  let details: { reason?: string }[] = []
  try {
    const body = (await res.json()) as GeminiErrorBody | null
    detail = typeof body?.error?.message === 'string' ? body.error.message : ''
    details = Array.isArray(body?.error?.details) ? body.error.details : []
  } catch {
    // Non-JSON error body — fall back to status mapping.
  }

  const { status } = res
  const isInvalidKey =
    status === 401 ||
    status === 403 ||
    (status === 400 &&
      (details.some((d) => d.reason === 'API_KEY_INVALID') ||
        /api key not valid|api_key_invalid/i.test(detail)))

  const code = isInvalidKey
    ? 'invalid_key'
    : status === 429
      ? 'rate_limited'
      : 'provider_error'

  const base =
    code === 'invalid_key'
      ? t('ai.invalidKey', { provider: 'Gemini' })
      : code === 'rate_limited'
        ? t('ai.rateLimited', { provider: 'Gemini' })
        : t('ai.apiError', { provider: 'Gemini', status: String(status) })

  const aiError = new AiError(detail ? `${base}: ${detail}` : base, {
    code,
    status: code === 'invalid_key' ? 401 : 502,
  })

  // Retry/cascade on transient capacity, server, rate-limit, and model-unavailable
  // errors (404). Never retry invalid API keys or bad non-key 400 requests.
  const retryable =
    !isInvalidKey &&
    (status === 429 || status === 404 || status === 408 || status >= 500)

  return new GeminiAttemptError(aiError, retryable)
}

async function callSingleGeminiModel(
  modelName: string,
  primaryModel: string,
  args: ProviderArgs & { tools?: GeminiToolRuntime },
  perAttemptTimeoutMs: number,
): Promise<ProviderResult> {
  const { apiKey, systemPrompt, messages, tools, thinkingLevel } = args
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(modelName)}:generateContent`
  // Always start each model attempt with a fresh contents array so partial
  // tool-call turns from a failed layer never pollute the next model.
  const contents: GeminiContent[] = normalizeForGemini(messages)
  const hasTools = Boolean(tools && tools.declarations.length > 0)
  const maxHops = hasTools ? Math.max(1, Math.min(6, tools?.maxHops ?? 4)) : 1
  const applyThinking =
    Boolean(thinkingLevel) &&
    modelName === primaryModel &&
    /^gemini-(4|3\.[5-9]|3-)/i.test(modelName) &&
    !/flash-lite/i.test(modelName)

  let promptTokens = 0
  let completionTokens = 0
  let totalTokens = 0
  let sawUsage = false

  for (let hop = 0; hop < maxHops; hop++) {
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    }
    if (applyThinking && thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel }
    }
    const payload: Record<string, unknown> = {
      contents,
      generationConfig,
    }
    if (systemPrompt.trim()) {
      payload.systemInstruction = { parts: [{ text: systemPrompt }] }
    }
    if (hasTools && tools) {
      payload.tools = [{ functionDeclarations: tools.declarations }]
    }

    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(perAttemptTimeoutMs),
      })
    } catch (err) {
      const netErr = toNetworkError(err)
      throw new GeminiAttemptError(netErr, RETRYABLE_ERROR_CODES.has(netErr.code))
    }

    if (!res.ok) {
      throw await geminiHttpError(res)
    }

    const data = (await res.json().catch(() => null)) as GeminiResponse | null
    const hopUsage = normalizeUsage({
      prompt: data?.usageMetadata?.promptTokenCount,
      completion: data?.usageMetadata?.candidatesTokenCount,
      total: data?.usageMetadata?.totalTokenCount,
    })
    if (hopUsage) {
      sawUsage = true
      promptTokens += hopUsage.promptTokens
      completionTokens += hopUsage.completionTokens
      totalTokens += hopUsage.totalTokens
    }

    const parts = data?.candidates?.[0]?.content?.parts ?? []
    const functionCalls = hasTools
      ? parts.filter((p) => p.functionCall && typeof p.functionCall.name === 'string')
      : []

    if (functionCalls.length > 0 && tools && hop < maxHops - 1) {
      // Append the model's function-call turn verbatim (preserving thoughtSignature for Gemini 3.5+)
      contents.push({
        role: 'model',
        parts: functionCalls.map((p) => ({
          functionCall: p.functionCall,
          ...(typeof p.thoughtSignature === 'string'
            ? { thoughtSignature: p.thoughtSignature }
            : {}),
        })),
      })

      const responseParts: GeminiPart[] = []
      for (const call of functionCalls) {
        const name = call.functionCall!.name
        const callArgs =
          call.functionCall?.args && typeof call.functionCall.args === 'object'
            ? call.functionCall.args
            : {}
        let output: Record<string, unknown>
        try {
          output = await tools.execute(name, callArgs)
        } catch (toolErr) {
          output = {
            ok: false,
            error:
              toolErr instanceof Error ? toolErr.message : 'Tool execution error',
          }
        }
        responseParts.push({
          functionResponse: {
            name,
            response: { result: output },
          },
        })
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      })
      continue
    }

    const text = parts
      .filter((p) => typeof p.text === 'string' && p.thought !== true)
      .map((p) => p.text)
      .join('')
      .trim()

    if (!text) {
      const emptyErr = new AiError(t('ai.emptyResponse', { provider: 'Gemini' }), {
        code: 'empty_response',
      })
      throw new GeminiAttemptError(emptyErr, true)
    }

    const usage: AiUsage | null = sawUsage
      ? { promptTokens, completionTokens, totalTokens }
      : null
    return { text, usage }
  }

  const emptyErr = new AiError(t('ai.emptyResponse', { provider: 'Gemini' }), {
    code: 'empty_response',
  })
  throw new GeminiAttemptError(emptyErr, true)
}

/**
 * Call Google Gemini's `generateContent` endpoint with the caller's own
 * API key via `x-goog-api-key`. Supports optional multi-hop function calling
 * when `tools` is supplied, accumulating token usage across hops.
 *
 * Automatically retries the primary model once with backoff and cascades
 * across a 5-layer verified Gemini fallback chain on transient errors
 * (503, 429, 500/502/504, 404 model unavailable, timeout, network, empty).
 */
export async function generateGemini(
  args: ProviderArgs & { tools?: GeminiToolRuntime },
): Promise<ProviderResult> {
  const { model, timeoutMs } = args
  const normalizedModel = model.trim().replace(/^models\//i, '')
  if (!normalizedModel) {
    throw new AiError('Model is required', { code: 'invalid_model', status: 400 })
  }

  const chain = buildGeminiFallbackChain(normalizedModel)
  // Primary gets 1 immediate attempt + 1 backoff retry, then layers 2–5 once each.
  const attempts = [chain[0], ...chain]

  let lastError: AiError | null = null

  for (let idx = 0; idx < attempts.length; idx++) {
    const candidate = attempts[idx]
    const attemptTimeoutMs =
      idx < attempts.length - 1
        ? Math.min(timeoutMs, 8_000)
        : Math.min(timeoutMs, 15_000)
    if (idx > 0) {
      const delay = FALLBACK_BACKOFF_MS[idx - 1] ?? 500
      await sleepMs(delay)
    }

    try {
      return await callSingleGeminiModel(
        candidate,
        normalizedModel,
        args,
        attemptTimeoutMs,
      )
    } catch (err) {
      if (err instanceof GeminiAttemptError) {
        lastError = err.aiError
        if (!err.retryable || idx === attempts.length - 1) {
          throw err.aiError
        }
        // Skip the duplicate retry of layer 1 when it times out or hits 429 quota
        // so we cascade immediately to faster fallback layers.
        if (
          idx === 0 &&
          attempts[1] === candidate &&
          (err.aiError.code === 'timeout' || err.aiError.code === 'rate_limited')
        ) {
          console.warn(
            `[ai/gemini] attempt 1/${attempts.length} (${candidate}) failed (${err.aiError.code}): ${err.aiError.message}; skipping retry and falling back immediately...`,
          )
          idx++
          continue
        }
        console.warn(
          `[ai/gemini] attempt ${idx + 1}/${attempts.length} (${candidate}) failed (${err.aiError.code}): ${err.aiError.message}; falling back...`,
        )
        continue
      }
      throw err
    }
  }

  throw (
    lastError ??
    new AiError(t('ai.emptyResponse', { provider: 'Gemini' }), {
      code: 'provider_error',
      status: 502,
    })
  )
}
