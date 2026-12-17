import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  executePartnerIdempotent,
  PLATFORM_MANAGED_KEY_MARKER,
} from '@/lib/partner/auth'

const DEFAULT_PT_SYSTEM_PROMPT =
  'Você é o assistente virtual oficial da loja no WhatsApp. Responda em português brasileiro de forma educada, objetiva e prestativa. Se não tiver certeza sobre alguma informação ou pedido específico, encaminhe para um atendente humano.'

/**
 * POST /api/partner/v1/merchants
 *
 * Provision (or idempotently return) a merchant workspace in WatBot for the
 * BALLX partnership, preconfigured with Portuguese defaults and WatBot's
 * managed Gemini AI tier.
 */
export async function POST(request: Request) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  let body: {
    external_merchant_id?: string
    email?: string
    business_name?: string
    plan?: string
    ai_monthly_reply_limit?: number
    locale?: string
    partner_config?: Record<string, unknown>
    system_prompt?: string
  }

  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const externalMerchantId =
    typeof body.external_merchant_id === 'string'
      ? body.external_merchant_id.trim()
      : ''
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const businessName =
    typeof body.business_name === 'string' ? body.business_name.trim() : ''

  if (!externalMerchantId || !email || !businessName) {
    return NextResponse.json(
      {
        error:
          'external_merchant_id, email, and business_name are required.',
      },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const idempotencyKey = request.headers.get('idempotency-key')

  return executePartnerIdempotent(
    db,
    {
      partnerSource: auth.partnerSource,
      idempotencyKey,
      endpoint: 'POST /api/partner/v1/merchants',
    },
    async () => {
      // 1. Return immediately if already provisioned for this external_merchant_id
      const { data: existing } = await db
        .from('accounts')
        .select(
          'id, name, owner_user_id, partner_plan, partner_status, ai_monthly_reply_limit, ai_monthly_replies_used, ai_extra_credits, locale',
        )
        .eq('partner_source', auth.partnerSource)
        .eq('external_merchant_id', externalMerchantId)
        .maybeSingle()

      if (existing) {
        return {
          status: 200,
          body: {
            created: false,
            merchant: {
              account_id: existing.id,
              external_merchant_id: externalMerchantId,
              owner_user_id: existing.owner_user_id,
              business_name: existing.name,
              plan: existing.partner_plan,
              status: existing.partner_status,
              ai_monthly_reply_limit: existing.ai_monthly_reply_limit,
              ai_monthly_replies_used: existing.ai_monthly_replies_used,
              ai_extra_credits: existing.ai_extra_credits,
              locale: existing.locale,
            },
          },
        }
      }

      // 2. Create Supabase Auth user (`handle_new_user` creates account + owner profile)
      let userId: string | null = null
      const randomPassword = `${randomBytes(24).toString('base64url')}Aa1!`
      const { data: createdUser, error: createErr } =
        await db.auth.admin.createUser({
          email,
          password: randomPassword,
          email_confirm: true,
          user_metadata: {
            full_name: businessName,
            partner_source: auth.partnerSource,
            external_merchant_id: externalMerchantId,
          },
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
            status: 400,
            body: {
              error: createErr.message || 'Failed to provision merchant user.',
            },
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
          status: 500,
          body: {
            error: 'Merchant user created but account linkage failed.',
          },
        }
      }

      const accountId = profile.account_id as string
      const plan =
        typeof body.plan === 'string' && body.plan.trim()
          ? body.plan.trim()
          : 'founders'
      const aiLimit =
        typeof body.ai_monthly_reply_limit === 'number' &&
        Number.isFinite(body.ai_monthly_reply_limit) &&
        body.ai_monthly_reply_limit >= 0
          ? Math.floor(body.ai_monthly_reply_limit)
          : 1000
      const locale =
        typeof body.locale === 'string' && body.locale.trim()
          ? body.locale.trim()
          : 'pt'
      const partnerConfig =
        body.partner_config && typeof body.partner_config === 'object'
          ? body.partner_config
          : {}

      // 4. Configure partner metadata & monthly AI quota on `accounts`
      const { error: acctErr } = await db
        .from('accounts')
        .update({
          name: businessName,
          partner_source: auth.partnerSource,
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
          status: 500,
          body: {
            error: acctErr.message || 'Failed to configure merchant workspace.',
          },
        }
      }

      // 5. Seed managed platform Gemini AI configuration (`gemini-2.5-flash-lite`)
      const systemPrompt =
        typeof body.system_prompt === 'string' && body.system_prompt.trim()
          ? body.system_prompt.trim()
          : DEFAULT_PT_SYSTEM_PROMPT

      await db.from('ai_configs').upsert(
        {
          account_id: accountId,
          user_id: userId,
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

      return {
        status: 201,
        body: {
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
        },
      }
    },
  )
}
