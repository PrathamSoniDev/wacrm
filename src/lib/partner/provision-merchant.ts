import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSiteUrl } from '@/lib/brand'
import {
  hashPartnerToken,
  PLATFORM_MANAGED_KEY_MARKER,
} from '@/lib/partner/auth'

export const DEFAULT_PT_SYSTEM_PROMPT =
  'Você é o assistente virtual oficial da loja no WhatsApp. Responda em português brasileiro de forma educada, objetiva e prestativa. Se não tiver certeza sobre alguma informação ou pedido específico, encaminhe para um atendente humano.'

export const DEFAULT_SSO_TTL_SECONDS = 300 // 5 minutes
export const DEFAULT_ONBOARDING_TTL_SECONDS = 1800 // 30 minutes

export interface ProvisionPartnerMerchantInput {
  external_merchant_id?: string
  email?: string
  business_name?: string
  full_name?: string
  phone?: string
  ballx_username?: string
  /** Optional existing BALLX password. Used only when length >= 8; never logged or stored in DB. */
  password?: string
  plan?: string
  ai_monthly_reply_limit?: number | null
  locale?: string
  partner_config?: Record<string, unknown>
  system_prompt?: string
}

export interface ProvisionedMerchantPayload {
  account_id: string
  external_merchant_id: string
  owner_user_id: string
  business_name: string
  plan: string | null
  status: string
  ai_monthly_reply_limit: number | null
  ai_monthly_replies_used: number
  ai_extra_credits: number
  locale: string
}

export type ProvisionPartnerMerchantResult =
  | {
      ok: true
      status: 200 | 201
      created: boolean
      merchant: ProvisionedMerchantPayload
    }
  | {
      ok: false
      status: 400 | 500
      error: string
    }

export function sanitizePartnerRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/dashboard'
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/dashboard'
  }
  return trimmed
}

export function sanitizePartnerReturnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

/**
 * Extract non-empty optional BALLX identity metadata to persist inside
 * `accounts.partner_config` (never stores passwords or secrets).
 */
function extractIdentityMetadata(input: ProvisionPartnerMerchantInput): Record<string, string> {
  const identity: Record<string, string> = {}
  if (typeof input.ballx_username === 'string' && input.ballx_username.trim()) {
    identity.ballx_username = input.ballx_username.trim()
  }
  if (typeof input.full_name === 'string' && input.full_name.trim()) {
    identity.full_name = input.full_name.trim()
  }
  if (typeof input.phone === 'string' && input.phone.trim()) {
    identity.ballx_phone = input.phone.trim()
  }
  return identity
}

/**
 * Provision (or idempotently return/update identity metadata for) a partner
 * merchant workspace in WatBot, preconfigured with managed Gemini AI.
 */
export async function provisionPartnerMerchant(
  db: SupabaseClient,
  partnerSource: string,
  input: ProvisionPartnerMerchantInput,
): Promise<ProvisionPartnerMerchantResult> {
  const externalMerchantId =
    typeof input.external_merchant_id === 'string'
      ? input.external_merchant_id.trim()
      : ''
  const email =
    typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const businessName =
    typeof input.business_name === 'string' ? input.business_name.trim() : ''

  if (!externalMerchantId || !email || !businessName) {
    return {
      ok: false,
      status: 400,
      error: 'external_merchant_id, email, and business_name are required.',
    }
  }

  const identityMeta = extractIdentityMetadata(input)

  // 1. Return immediately if already provisioned for this external_merchant_id
  const { data: existing } = await db
    .from('accounts')
    .select(
      'id, name, owner_user_id, partner_plan, partner_status, ai_monthly_reply_limit, ai_monthly_replies_used, ai_extra_credits, locale, partner_config',
    )
    .eq('partner_source', partnerSource)
    .eq('external_merchant_id', externalMerchantId)
    .maybeSingle()

  if (existing) {
    // Merge newly supplied identity metadata, partner_config (e.g. scoped
    // store_bot_api_key / ballx_vendor_id), and optional plan/limit upgrades.
    const currentCfg =
      existing.partner_config &&
      typeof existing.partner_config === 'object' &&
      !Array.isArray(existing.partner_config)
        ? (existing.partner_config as Record<string, unknown>)
        : {}
    const incomingCfg =
      input.partner_config &&
      typeof input.partner_config === 'object' &&
      !Array.isArray(input.partner_config)
        ? input.partner_config
        : {}
    const mergedCfg: Record<string, unknown> = { ...currentCfg }
    let cfgChanged = false
    for (const [k, v] of Object.entries({ ...incomingCfg, ...identityMeta })) {
      if (v !== undefined && JSON.stringify(mergedCfg[k]) !== JSON.stringify(v)) {
        mergedCfg[k] = v
        cfgChanged = true
      }
    }

    const updates: Record<string, unknown> = {}
    if (cfgChanged) {
      updates.partner_config = mergedCfg
    }

    let nextPlan = (existing.partner_plan as string | null) ?? null
    if (typeof input.plan === 'string' && input.plan.trim() && input.plan.trim() !== nextPlan) {
      nextPlan = input.plan.trim()
      updates.partner_plan = nextPlan
    }

    let nextLimit = (existing.ai_monthly_reply_limit as number | null) ?? null
    if (input.ai_monthly_reply_limit === null && nextLimit !== null) {
      nextLimit = null
      updates.ai_monthly_reply_limit = null
    } else if (
      typeof input.ai_monthly_reply_limit === 'number' &&
      Number.isFinite(input.ai_monthly_reply_limit) &&
      input.ai_monthly_reply_limit >= 0
    ) {
      const floored = Math.floor(input.ai_monthly_reply_limit)
      if (floored !== nextLimit) {
        nextLimit = floored
        updates.ai_monthly_reply_limit = floored
      }
    }

    if (Object.keys(updates).length > 0) {
      await db.from('accounts').update(updates).eq('id', existing.id)
    }

    return {
      ok: true,
      status: 200,
      created: false,
      merchant: {
        account_id: existing.id as string,
        external_merchant_id: externalMerchantId,
        owner_user_id: existing.owner_user_id as string,
        business_name: existing.name as string,
        plan: nextPlan,
        status: existing.partner_status as string,
        ai_monthly_reply_limit: nextLimit,
        ai_monthly_replies_used: (existing.ai_monthly_replies_used as number) ?? 0,
        ai_extra_credits: (existing.ai_extra_credits as number) ?? 0,
        locale: (existing.locale as string) ?? 'pt',
      },
    }
  }

  // 2. Create Supabase Auth user (`handle_new_user` creates account + owner profile)
  const suppliedPassword =
    typeof input.password === 'string' && input.password.length >= 8
      ? input.password
      : null
  const initialPassword =
    suppliedPassword ?? `${randomBytes(24).toString('base64url')}Aa1!`

  const fullName = identityMeta.full_name || businessName
  const userMetadata: Record<string, unknown> = {
    full_name: fullName,
    partner_source: partnerSource,
    external_merchant_id: externalMerchantId,
    ...(identityMeta.ballx_username
      ? { ballx_username: identityMeta.ballx_username }
      : {}),
    ...(identityMeta.ballx_phone
      ? { ballx_phone: identityMeta.ballx_phone }
      : {}),
  }

  let userId: string | null = null
  const { data: createdUser, error: createErr } = await db.auth.admin.createUser({
    email,
    password: initialPassword,
    email_confirm: true,
    user_metadata: userMetadata,
  })

  if (createErr) {
    // Fallback: check if email already exists in profiles (e.g. partial retry)
    const { data: existingProfile } = await db
      .from('profiles')
      .select('user_id')
      .eq('email', email)
      .maybeSingle()
    if (!existingProfile?.user_id) {
      return {
        ok: false,
        status: 400,
        error: createErr.message || 'Failed to provision merchant user.',
      }
    }
    userId = existingProfile.user_id as string
  } else {
    userId = createdUser.user.id
  }

  // 3. Resolve the created (or existing) profile's account_id
  const { data: profile, error: profileErr } = await db
    .from('profiles')
    .select('account_id')
    .eq('user_id', userId)
    .maybeSingle()

  if (profileErr || !profile?.account_id) {
    return {
      ok: false,
      status: 500,
      error: 'Merchant user created but account linkage failed.',
    }
  }

  const accountId = profile.account_id as string
  const plan =
    typeof input.plan === 'string' && input.plan.trim()
      ? input.plan.trim()
      : 'founders'

  const isUnlimitedInternal =
    input.ai_monthly_reply_limit === null || plan === 'internal_ballx'
  const aiLimit: number | null = isUnlimitedInternal
    ? null
    : typeof input.ai_monthly_reply_limit === 'number' &&
        Number.isFinite(input.ai_monthly_reply_limit) &&
        input.ai_monthly_reply_limit >= 0
      ? Math.floor(input.ai_monthly_reply_limit)
      : 1000

  const locale =
    typeof input.locale === 'string' && input.locale.trim()
      ? input.locale.trim()
      : 'pt'

  const basePartnerConfig =
    input.partner_config &&
    typeof input.partner_config === 'object' &&
    !Array.isArray(input.partner_config)
      ? input.partner_config
      : {}
  const partnerConfig: Record<string, unknown> = {
    ...basePartnerConfig,
    ...identityMeta,
  }

  // 4. Configure partner metadata & monthly AI quota on `accounts`
  const { error: acctErr } = await db
    .from('accounts')
    .update({
      name: businessName,
      partner_source: partnerSource,
      external_merchant_id: externalMerchantId,
      partner_plan: plan,
      partner_status: 'active',
      ai_monthly_reply_limit: aiLimit,
      ai_monthly_replies_used: 0,
      ai_extra_credits: 0,
      use_platform_ai: true,
      locale,
      partner_config: partnerConfig,
    })
    .eq('id', accountId)

  if (acctErr) {
    return {
      ok: false,
      status: 500,
      error: acctErr.message || 'Failed to configure merchant workspace.',
    }
  }

  // 5. Seed managed platform Gemini AI configuration (`gemini-2.5-flash-lite`)
  const systemPrompt =
    typeof input.system_prompt === 'string' && input.system_prompt.trim()
      ? input.system_prompt.trim()
      : DEFAULT_PT_SYSTEM_PROMPT

  const { error: aiCfgErr } = await db.from('ai_configs').upsert(
    {
      account_id: accountId,
      created_by: userId,
      provider: 'gemini',
      model: 'gemini-2.5-flash-lite',
      base_url: null,
      api_key: PLATFORM_MANAGED_KEY_MARKER,
      system_prompt: systemPrompt,
      is_active: true,
      auto_reply_enabled: true,
      auto_reply_max_per_conversation: 10,
    },
    { onConflict: 'account_id' },
  )
  if (aiCfgErr) {
    console.error(
      `[provision-merchant] failed to seed ai_configs for account ${accountId}:`,
      aiCfgErr,
    )
  }

  return {
    ok: true,
    status: 201,
    created: true,
    merchant: {
      account_id: accountId,
      external_merchant_id: externalMerchantId,
      owner_user_id: userId,
      business_name: businessName,
      plan,
      status: 'active',
      ai_monthly_reply_limit: aiLimit,
      ai_monthly_replies_used: 0,
      ai_extra_credits: 0,
      locale,
    },
  }
}

export async function issuePartnerSsoSession(
  db: SupabaseClient,
  args: {
    accountId: string
    userId: string
    redirectPath?: unknown
  },
): Promise<
  | { ok: true; url: string; expires_at: string; redirect_path: string }
  | { ok: false; error: string }
> {
  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashPartnerToken(rawToken)
  const redirectPath = sanitizePartnerRedirectPath(args.redirectPath)
  const expiresAt = new Date(
    Date.now() + DEFAULT_SSO_TTL_SECONDS * 1000,
  ).toISOString()

  const { error } = await db.from('partner_sso_tokens').insert({
    account_id: args.accountId,
    user_id: args.userId,
    token_hash: tokenHash,
    redirect_path: redirectPath,
    expires_at: expiresAt,
  })

  if (error) {
    return { ok: false, error: 'Failed to issue SSO token.' }
  }

  return {
    ok: true,
    url: `${getSiteUrl()}/auth/partner-sso?token=${encodeURIComponent(rawToken)}`,
    expires_at: expiresAt,
    redirect_path: redirectPath,
  }
}

export async function issuePartnerOnboardingLink(
  db: SupabaseClient,
  args: {
    accountId: string
    partnerSource: string
    returnUrl?: unknown
    coexistenceDefault?: boolean
  },
): Promise<
  | {
      ok: true
      url: string
      relative_path: string
      expires_at: string
      coexistence_default: boolean
    }
  | { ok: false; error: string }
> {
  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashPartnerToken(rawToken)
  const returnUrl = sanitizePartnerReturnUrl(args.returnUrl)
  const coexistenceDefault = args.coexistenceDefault !== false
  const expiresAt = new Date(
    Date.now() + DEFAULT_ONBOARDING_TTL_SECONDS * 1000,
  ).toISOString()

  const { error } = await db.from('partner_onboarding_tokens').insert({
    account_id: args.accountId,
    partner_source: args.partnerSource,
    token_hash: tokenHash,
    return_url: returnUrl,
    coexistence_default: coexistenceDefault,
    expires_at: expiresAt,
  })

  if (error) {
    return { ok: false, error: 'Failed to issue WhatsApp onboarding link.' }
  }

  const relativePath = `/connect/whatsapp?token=${encodeURIComponent(rawToken)}`
  return {
    ok: true,
    url: `${getSiteUrl()}${relativePath}`,
    relative_path: relativePath,
    expires_at: expiresAt,
    coexistence_default: coexistenceDefault,
  }
}
