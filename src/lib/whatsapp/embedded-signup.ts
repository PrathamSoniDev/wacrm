import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  listWabaPhoneNumbers,
  MetaApiError,
  registerPhoneNumber,
  subscribeWabaToApp,
  verifyPhoneNumber,
  type MetaPhoneInfo,
} from './meta-api'
import {
  explainMetaError,
  metaErrorPayload,
  type MetaConnectStep,
} from './meta-error-explain'
import {
  describeWabaPhoneMismatch,
  isNumericMetaId,
  phoneNumberBelongsToWaba,
} from './waba-pairing'
import { encrypt } from './encryption'
import { resolveVerifyTokenForSave } from './verify-token'
import { emitPartnerWebhook } from '@/lib/partner/webhooks'
import { seedBallxBillingTemplates } from '@/lib/partner/ballx-billing-templates'
import {
  buildMetaHostedEmbeddedSignupUrl,
  DEFAULT_META_APP_ID,
  DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID,
  META_JS_SDK_VERSION,
  META_OAUTH_GRAPH_VERSION,
} from './embedded-signup-config'

const META_OAUTH_BASE = `https://graph.facebook.com/${META_OAUTH_GRAPH_VERSION}`

export class EmbeddedSignupError extends Error {
  readonly status: number
  readonly code: string
  readonly meta?: Record<string, unknown> | null

  constructor(
    message: string,
    opts: { status?: number; code?: string; meta?: Record<string, unknown> | null } = {},
  ) {
    super(message)
    this.name = 'EmbeddedSignupError'
    this.status = opts.status ?? 400
    this.code = opts.code ?? 'embedded_signup_error'
    this.meta = opts.meta ?? null
  }
}

export interface EmbeddedSignupPublicConfig {
  enabled: boolean
  appId: string | null
  configId: string | null
  sdkVersion: string
  hostedUrl: string
}

/**
 * Public client-safe configuration for Meta WhatsApp Embedded Signup.
 * Only exposes `NEXT_PUBLIC_META_APP_ID` and
 * `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID` (falling back to the
 * registered WatBot Meta App defaults) — never `META_APP_SECRET`.
 */
export function getEmbeddedSignupPublicConfig(): EmbeddedSignupPublicConfig {
  const appId =
    process.env.NEXT_PUBLIC_META_APP_ID?.trim() ||
    process.env.META_APP_ID?.trim() ||
    DEFAULT_META_APP_ID
  const configId =
    process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID?.trim() ||
    DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID
  return {
    enabled: Boolean(appId && configId),
    appId,
    configId,
    sdkVersion: META_JS_SDK_VERSION,
    hostedUrl: buildMetaHostedEmbeddedSignupUrl({ appId, configId }),
  }
}

export function resolveMetaAppCredentials(): {
  appId: string
  appSecret: string
} {
  const appId =
    process.env.META_APP_ID?.trim() ||
    process.env.NEXT_PUBLIC_META_APP_ID?.trim() ||
    DEFAULT_META_APP_ID
  // META_APP_SECRET supports comma-separated multi-app webhook secrets; the
  // first entry is always WatBot's primary Meta App secret for OAuth exchange.
  const rawSecret = process.env.META_APP_SECRET ?? ''
  const appSecret =
    rawSecret
      .split(',')
      .map((s) => s.trim())
      .find(Boolean) ?? ''

  if (!appId || !appSecret) {
    throw new EmbeddedSignupError(
      'Meta Embedded Signup is not configured on the server (META_APP_ID / META_APP_SECRET missing).',
      { status: 503, code: 'embedded_signup_unconfigured' },
    )
  }

  return { appId, appSecret }
}

export interface ExchangeCodeArgs {
  code: string
  appId: string
  appSecret: string
  redirectUri?: string
}

export interface ExchangeCodeResult {
  accessToken: string
  tokenType?: string
  expiresIn?: number
}

/**
 * Exchange a short-lived Meta OAuth authorization `code` returned by
 * `FB.login({ config_id, response_type: 'code' })` or hosted redirect
 * for a WhatsApp Business System User / business integration access token.
 *
 * Uses `POST https://graph.facebook.com/v25.0/oauth/access_token` per Meta's
 * Embedded Signup Builder v4 Exchange Token specification.
 */
export async function exchangeEmbeddedSignupCode(
  args: ExchangeCodeArgs,
): Promise<ExchangeCodeResult> {
  const bodyPayload: Record<string, string> = {
    client_id: args.appId,
    client_secret: args.appSecret,
    code: args.code,
  }
  if (args.redirectUri?.trim()) {
    bodyPayload.redirect_uri = args.redirectUri.trim()
  }

  const response = await fetch(`${META_OAUTH_BASE}/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
  })

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string
    token_type?: string
    expires_in?: number
    error?: {
      message?: string
      code?: number
      error_subcode?: number
      type?: string
      fbtrace_id?: string
    }
  }

  if (!response.ok || !payload.access_token) {
    throw new MetaApiError(
      payload.error?.message ??
        `Meta OAuth code exchange failed (${response.status})`,
      {
        code: payload.error?.code ?? null,
        subcode: payload.error?.error_subcode ?? null,
        type: payload.error?.type ?? null,
        fbtraceId: payload.error?.fbtrace_id ?? null,
        httpStatus: response.status,
      },
    )
  }

  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type,
    expiresIn: payload.expires_in,
  }
}

export interface DiscoverWabaAndPhoneArgs {
  accessToken: string
  wabaId?: string | null
  phoneNumberId?: string | null
  appId: string
  appSecret: string
}

interface DebugTokenPayload {
  data?: {
    granular_scopes?: Array<{
      scope?: string
      target_ids?: string[]
    }>
  }
}

/**
 * Resolve `wabaId` and `phoneNumberId` when Meta's client `WA_EMBEDDED_SIGNUP`
 * session info omits one or both IDs (e.g. popup blockers or older SDK builds).
 */
export async function discoverWabaAndPhone(
  args: DiscoverWabaAndPhoneArgs,
): Promise<{ wabaId: string; phoneNumberId: string }> {
  let wabaId = args.wabaId?.trim() || ''
  let phoneNumberId = args.phoneNumberId?.trim() || ''

  if (!wabaId) {
    const appAccessToken = `${args.appId}|${args.appSecret}`
    const debugParams = new URLSearchParams({
      input_token: args.accessToken,
      access_token: appAccessToken,
    })
    const debugRes = await fetch(
      `${META_OAUTH_BASE}/debug_token?${debugParams.toString()}`,
    )
    if (debugRes.ok) {
      const debugJson = (await debugRes.json().catch(() => ({}))) as DebugTokenPayload
      const scopes = debugJson.data?.granular_scopes ?? []
      for (const s of scopes) {
        if (
          (s.scope === 'whatsapp_business_management' ||
            s.scope === 'whatsapp_business_messaging') &&
          Array.isArray(s.target_ids) &&
          s.target_ids.length > 0
        ) {
          wabaId = String(s.target_ids[0]).trim()
          break
        }
      }
    }

    // Tech Provider System User fallback: inspect shared client WABAs under META_BUSINESS_ID
    const systemUserToken = process.env.META_SYSTEM_USER_TOKEN?.trim()
    const businessId = process.env.META_BUSINESS_ID?.trim()
    if (!wabaId && systemUserToken && businessId) {
      const clientWabasRes = await fetch(
        `${META_OAUTH_BASE}/${encodeURIComponent(businessId)}/client_whatsapp_business_accounts?limit=20`,
        { headers: { Authorization: `Bearer ${systemUserToken}` } },
      ).catch(() => null)
      if (clientWabasRes?.ok) {
        const wabasJson = (await clientWabasRes.json().catch(() => ({}))) as {
          data?: Array<{ id?: string }>
        }
        const firstId = wabasJson.data?.[0]?.id?.trim()
        if (firstId) wabaId = firstId
      }
    }
  }

  if (!wabaId || !isNumericMetaId(wabaId)) {
    throw new EmbeddedSignupError(
      'Could not determine the WhatsApp Business Account ID (WABA ID) from Meta Embedded Signup. Please retry signup and grant WhatsApp Business permissions.',
      { status: 400, code: 'missing_waba_id' },
    )
  }

  if (!phoneNumberId) {
    const numbers = await listWabaPhoneNumbers({
      wabaId,
      accessToken: args.accessToken,
    })
    if (numbers.length === 0 || !numbers[0]?.id) {
      throw new EmbeddedSignupError(
        'No WhatsApp phone number was found under the connected WhatsApp Business Account.',
        { status: 400, code: 'missing_phone_number_id' },
      )
    }
    phoneNumberId = numbers[0].id
  }

  if (!isNumericMetaId(phoneNumberId)) {
    throw new EmbeddedSignupError('Invalid phone_number_id returned by Meta.', {
      status: 400,
      code: 'invalid_phone_number_id',
    })
  }

  return { wabaId, phoneNumberId }
}

export interface CompleteEmbeddedSignupArgs {
  db: SupabaseClient
  accountId: string
  actorUserId: string
  code: string
  wabaId?: string | null
  phoneNumberId?: string | null
  coexistence?: boolean
  pin?: string | null
  redirectUri?: string
}

export interface CompleteEmbeddedSignupResult {
  success: boolean
  saved: boolean
  registered: boolean
  registration_skipped: boolean
  coexistence_enabled: boolean
  phone_number_id: string
  waba_id: string
  phone_info: MetaPhoneInfo
  registration_error?: string | null
}

function throwMetaStepError(
  err: unknown,
  step: MetaConnectStep,
  ctx: { phoneNumberId?: string | null; wabaId?: string | null },
): never {
  const explained = explainMetaError(err, step, ctx)
  throw new EmbeddedSignupError(explained.summary, {
    status: explained.httpStatus,
    code: `meta_${step}_failed`,
    meta: metaErrorPayload(explained) as unknown as Record<string, unknown>,
  })
}

/**
 * Full server-side Meta WhatsApp Embedded Signup completion flow shared by:
 *   1. Core WatBot SaaS (`POST /api/whatsapp/embedded-signup`)
 *   2. BALLX Hosted Onboarding (`POST /api/partner/embedded-signup`)
 */
export async function completeEmbeddedSignupForAccount(
  args: CompleteEmbeddedSignupArgs,
): Promise<CompleteEmbeddedSignupResult> {
  const {
    db,
    accountId,
    actorUserId,
    code,
    coexistence = false,
    pin,
    redirectUri,
  } = args

  if (!code || typeof code !== 'string' || !code.trim()) {
    throw new EmbeddedSignupError('Authorization code is required.', {
      status: 400,
      code: 'missing_code',
    })
  }

  if (pin !== undefined && pin !== null && pin !== '' && !/^\d{6}$/.test(pin)) {
    throw new EmbeddedSignupError(
      'Two-step verification PIN must be exactly 6 digits.',
      { status: 400, code: 'invalid_pin' },
    )
  }

  const { appId, appSecret } = resolveMetaAppCredentials()

  // 1. Exchange Meta OAuth code for token
  let accessToken: string
  try {
    const exchanged = await exchangeEmbeddedSignupCode({
      code: code.trim(),
      appId,
      appSecret,
      redirectUri,
    })
    accessToken = exchanged.accessToken
  } catch (err) {
    if (err instanceof EmbeddedSignupError) throw err
    const msg =
      err instanceof Error ? err.message : 'Failed to exchange Meta OAuth code.'
    throw new EmbeddedSignupError(msg, {
      status: 400,
      code: 'oauth_exchange_failed',
    })
  }

  // 2. Resolve WABA ID & Phone Number ID
  const { wabaId, phoneNumberId } = await discoverWabaAndPhone({
    accessToken,
    wabaId: args.wabaId,
    phoneNumberId: args.phoneNumberId,
    appId,
    appSecret,
  })

  // 3. Enforce single-tenant ownership per active WhatsApp phone_number_id
  const { data: claimed, error: claimedError } = await db
    .from('whatsapp_config')
    .select('account_id, status')
    .eq('phone_number_id', phoneNumberId)
    .neq('account_id', accountId)
    .maybeSingle()

  if (claimedError) {
    throw new EmbeddedSignupError(
      'Failed to validate WhatsApp number ownership.',
      { status: 500, code: 'ownership_check_failed' },
    )
  }
  if (claimed && claimed.status !== 'disconnected') {
    throw new EmbeddedSignupError(
      'This WhatsApp phone number is already linked to another WatBot workspace.',
      { status: 409, code: 'phone_number_already_claimed' },
    )
  }

  // 4. Verify number metadata & prove it belongs to the WABA
  let phoneInfo: MetaPhoneInfo
  try {
    phoneInfo = await verifyPhoneNumber({ phoneNumberId, accessToken })
  } catch (err) {
    throwMetaStepError(err, 'verify_number', { phoneNumberId, wabaId })
  }

  try {
    const wabaNumbers = await listWabaPhoneNumbers({ wabaId, accessToken })
    if (!phoneNumberBelongsToWaba(wabaNumbers, phoneNumberId)) {
      throw new EmbeddedSignupError(
        describeWabaPhoneMismatch(wabaNumbers, phoneNumberId, wabaId),
        { status: 400, code: 'waba_phone_mismatch' },
      )
    }
  } catch (err) {
    if (err instanceof EmbeddedSignupError) throw err
    throwMetaStepError(err, 'waba_phone_numbers', { phoneNumberId, wabaId })
  }

  // 5. Subscribe WABA to WatBot's Meta App webhook
  try {
    await subscribeWabaToApp({ wabaId, accessToken })
  } catch (err) {
    throwMetaStepError(err, 'subscribe_waba', { phoneNumberId, wabaId })
  }
  const subscribedAppsAt = new Date().toISOString()

  // 6. Existing row lookup to preserve stored verify_token if present
  const { data: existing } = await db
    .from('whatsapp_config')
    .select('id, verify_token, registered_at, phone_number_id')
    .eq('account_id', accountId)
    .maybeSingle()

  // 7. Registration handling:
  //    - Coexistence (WhatsApp Business App stays active): Meta handles
  //      coexistence provisioning during Embedded Signup; do not overwrite with /register.
  //    - Standard Cloud API: if PIN is passed, call /register; otherwise mark
  //      registration_skipped unless already registered for this number.
  let registeredAt: string | null =
    existing?.phone_number_id === phoneNumberId && existing?.registered_at
      ? existing.registered_at
      : null
  let registrationError: string | null = null
  let registrationSkipped = false

  if (coexistence) {
    registeredAt = registeredAt ?? new Date().toISOString()
  } else if (!registeredAt) {
    if (pin) {
      try {
        await registerPhoneNumber({ phoneNumberId, accessToken, pin })
        registeredAt = new Date().toISOString()
      } catch (err) {
        const explained = explainMetaError(err, 'register', {
          phoneNumberId,
          wabaId,
        })
        registrationError = explained.summary
      }
    } else {
      registrationSkipped = true
    }
  }

  // 8. Encrypt credentials at rest
  const encryptedAccessToken = encrypt(accessToken)
  const fallbackVerify =
    existing?.verify_token ? undefined : randomBytes(24).toString('hex')
  const encryptedVerifyToken = resolveVerifyTokenForSave(
    fallbackVerify,
    existing?.verify_token ?? null,
  )

  const nowIso = new Date().toISOString()
  const baseRow = {
    phone_number_id: phoneNumberId,
    waba_id: wabaId,
    access_token: encryptedAccessToken,
    verify_token: encryptedVerifyToken,
    status: registrationError ? 'disconnected' : 'connected',
    connected_at: registrationError ? null : nowIso,
    registered_at: registrationError ? null : registeredAt,
    subscribed_apps_at: subscribedAppsAt,
    last_registration_error: registrationError,
    connection_method: 'embedded_signup' as const,
    coexistence_enabled: coexistence,
    display_phone_number: phoneInfo.display_phone_number ?? null,
    verified_name: phoneInfo.verified_name ?? null,
    updated_at: nowIso,
  }

  if (existing) {
    const { error: updateErr } = await db
      .from('whatsapp_config')
      .update(baseRow)
      .eq('account_id', accountId)
    if (updateErr) {
      throw new EmbeddedSignupError('Failed to update WhatsApp configuration.', {
        status: 500,
        code: 'db_update_failed',
      })
    }
  } else {
    const { error: insertErr } = await db
      .from('whatsapp_config')
      .insert({
        account_id: accountId,
        user_id: actorUserId,
        ...baseRow,
      })
    if (insertErr) {
      throw new EmbeddedSignupError('Failed to save WhatsApp configuration.', {
        status: 500,
        code: 'db_insert_failed',
      })
    }
  }

  // 9. Notify partner platform if this workspace belongs to BALLX
  if (!registrationError) {
    const { data: acct } = await db
      .from('accounts')
      .select('partner_source, external_merchant_id')
      .eq('id', accountId)
      .maybeSingle()

    if (acct?.partner_source) {
      await emitPartnerWebhook(db, {
        partnerSource: acct.partner_source,
        accountId,
        eventType: 'merchant.whatsapp_connected',
        data: {
          external_merchant_id: acct.external_merchant_id,
          phone_number_id: phoneNumberId,
          waba_id: wabaId,
          display_phone_number: phoneInfo.display_phone_number ?? null,
          verified_name: phoneInfo.verified_name ?? null,
          coexistence_enabled: coexistence,
        },
      })
      if (acct.partner_source === 'ballx') {
        void seedBallxBillingTemplates(db, accountId).catch((err) => {
          console.warn('[ballx-billing-templates] embedded-signup auto-seed warning:', err)
        })
      }
    }
  }

  return {
    success: !registrationError,
    saved: true,
    registered: Boolean(registeredAt) && !registrationError,
    registration_skipped: registrationSkipped,
    coexistence_enabled: coexistence,
    phone_number_id: phoneNumberId,
    waba_id: wabaId,
    phone_info: phoneInfo,
    registration_error: registrationError,
  }
}
