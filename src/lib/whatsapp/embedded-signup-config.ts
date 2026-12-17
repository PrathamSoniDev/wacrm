/**
 * Centralized Meta WhatsApp Embedded Signup configuration and hosted URL builder.
 *
 * Keeps the Meta App ID, Embedded Signup Config ID, JS SDK version (`v27.0`),
 * OAuth exchange version (`v25.0`), and Meta-hosted onboarding URL in one
 * client-safe module shared by:
 *   - Global Facebook JS SDK boot (`src/app/layout.tsx`)
 *   - Core WatBot Settings (`src/components/settings/whatsapp-config.tsx`)
 *   - BALLX Hosted Onboarding (`/connect/whatsapp`)
 *   - Server API routes (`/api/whatsapp/embedded-signup`, `/api/partner/embedded-signup`)
 */

export const DEFAULT_META_APP_ID = '1038661509275288'
export const DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID = '958967120633325'
export const META_JS_SDK_VERSION = 'v27.0'
export const META_OAUTH_GRAPH_VERSION = 'v25.0'
export const META_HOSTED_ONBOARD_URL =
  'https://business.facebook.com/messaging/whatsapp/onboard/'

export interface EmbeddedSignupPrefill {
  businessName?: string
  email?: string
  website?: string
  country?: string
}

export interface MetaEmbeddedSignupConfig {
  appId: string
  configId: string
  sdkVersion: string
  enabled: boolean
}

export function resolveMetaEmbeddedSignupConfig(override?: {
  appId?: string | null
  configId?: string | null
}): MetaEmbeddedSignupConfig {
  const appId =
    override?.appId?.trim() ||
    process.env.NEXT_PUBLIC_META_APP_ID?.trim() ||
    DEFAULT_META_APP_ID
  const configId =
    override?.configId?.trim() ||
    process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID?.trim() ||
    DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID

  return {
    appId,
    configId,
    sdkVersion: META_JS_SDK_VERSION,
    enabled: Boolean(appId && configId),
  }
}

/**
 * Shared `extras` payload passed both to `FB.login(..., { extras })` and to the
 * Meta-hosted Embedded Signup landing page query string.
 */
export function buildEmbeddedSignupExtras(opts?: {
  coexistence?: boolean
  prefill?: EmbeddedSignupPrefill
}): Record<string, unknown> {
  const extras: Record<string, unknown> = {
    sessionInfoVersion: '3',
    version: 'v4',
  }

  if (opts?.coexistence) {
    extras.featureType = 'whatsapp_business_app_onboarding'
  }

  const businessPrefill: Record<string, string> = {}
  if (opts?.prefill?.businessName?.trim()) {
    businessPrefill.name = opts.prefill.businessName.trim()
  }
  if (opts?.prefill?.email?.trim()) {
    businessPrefill.email = opts.prefill.email.trim()
  }
  if (opts?.prefill?.website?.trim()) {
    businessPrefill.website = opts.prefill.website.trim()
  }
  if (opts?.prefill?.country?.trim()) {
    businessPrefill.address = opts.prefill.country.trim()
  }

  if (Object.keys(businessPrefill).length > 0) {
    extras.setup = { business: businessPrefill }
  }

  return extras
}

/**
 * Build the official Meta-hosted WhatsApp Embedded Signup landing page URL:
 *   https://business.facebook.com/messaging/whatsapp/onboard/?app_id=1038661509275288&config_id=958967120633325&extras=%7B%22sessionInfoVersion%22%3A%223%22%2C%22version%22%3A%22v4%22%7D
 */
export function buildMetaHostedEmbeddedSignupUrl(opts?: {
  appId?: string | null
  configId?: string | null
  coexistence?: boolean
  prefill?: EmbeddedSignupPrefill
  redirectUri?: string | null
  state?: string | null
}): string {
  const { appId, configId } = resolveMetaEmbeddedSignupConfig({
    appId: opts?.appId,
    configId: opts?.configId,
  })

  const extras = buildEmbeddedSignupExtras({
    coexistence: opts?.coexistence,
    prefill: opts?.prefill,
  })

  const params = new URLSearchParams({
    app_id: appId,
    config_id: configId,
    extras: JSON.stringify(extras),
  })
  if (opts?.redirectUri?.trim()) {
    params.set('redirect_uri', opts.redirectUri.trim())
  }
  if (opts?.state?.trim()) {
    params.set('state', opts.state.trim())
  }

  return `${META_HOSTED_ONBOARD_URL}?${params.toString()}`
}
