import { AiError } from './types'

export type UserErrorLocale = 'pt' | 'en'

export interface FriendlyAiError {
  message: string
  code: string
  status: number
}

const MESSAGES: Record<
  UserErrorLocale,
  {
    invalid_key: string
    key_decrypt_failed: string
    rate_limited: string
    timeout: string
    unavailable: string
  }
> = {
  pt: {
    invalid_key:
      'A configuração da chave de IA é inválida. Verifique as configurações de IA no painel.',
    key_decrypt_failed:
      'Não foi possível carregar a configuração de IA salva. Salve a configuração novamente.',
    rate_limited:
      'O assistente de IA está com alta demanda no momento. Tente novamente em alguns segundos ou responda manualmente.',
    timeout:
      'O assistente de IA demorou mais que o esperado para responder. Tente novamente em instantes.',
    unavailable:
      'O assistente de IA está temporariamente indisponível. Tente novamente em instantes ou responda manualmente.',
  },
  en: {
    invalid_key:
      'The configured AI API key is invalid. Please check your AI settings.',
    key_decrypt_failed:
      'Unable to read the saved AI configuration. Please re-save your AI settings.',
    rate_limited:
      'The AI assistant is experiencing high demand right now. Please try again in a few seconds or reply manually.',
    timeout:
      'The AI assistant took longer than expected to respond. Please try again shortly.',
    unavailable:
      'The AI assistant is temporarily unavailable. Please try again shortly or reply manually.',
  },
}

/**
 * Map internal AI/provider errors into calm, user-friendly messages without
 * leaking raw HTTP status codes, provider names, model IDs, or upstream URLs.
 * Full technical error details should always be logged server-side only.
 */
export function formatUserFriendlyAiError(
  err: unknown,
  locale: UserErrorLocale = 'en',
): FriendlyAiError {
  const copy = MESSAGES[locale] ?? MESSAGES.en

  if (err instanceof AiError) {
    switch (err.code) {
      case 'invalid_key':
        return { message: copy.invalid_key, code: 'invalid_key', status: 401 }
      case 'key_decrypt_failed':
        return {
          message: copy.key_decrypt_failed,
          code: 'key_decrypt_failed',
          status: 400,
        }
      case 'rate_limited':
        return { message: copy.rate_limited, code: 'rate_limited', status: 503 }
      case 'timeout':
        return { message: copy.timeout, code: 'timeout', status: 504 }
      case 'provider_error':
      case 'network_error':
      case 'empty_response':
      case 'invalid_model':
      default:
        return {
          message: copy.unavailable,
          code: err.code || 'ai_unavailable',
          status: 503,
        }
    }
  }

  return {
    message: copy.unavailable,
    code: 'ai_unavailable',
    status: 503,
  }
}
