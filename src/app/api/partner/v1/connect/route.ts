import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  executePartnerIdempotent,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'
import {
  issuePartnerOnboardingLink,
  issuePartnerSsoSession,
  provisionPartnerMerchant,
  sanitizePartnerRedirectPath,
  type ProvisionPartnerMerchantInput,
} from '@/lib/partner/provision-merchant'

type ConnectFlow = 'dashboard' | 'whatsapp_onboarding' | 'settings'

interface ConnectRequestBody extends ProvisionPartnerMerchantInput {
  flow?: ConnectFlow | string
  redirect_path?: string
  return_url?: string
  coexistence_default?: boolean
}

function normalizeFlow(raw: unknown): ConnectFlow {
  if (raw === 'whatsapp_onboarding' || raw === 'settings') {
    return raw
  }
  return 'dashboard'
}

/**
 * POST /api/partner/v1/connect
 *
 * One-click "Connect WatBot" entrypoint for BALLX merchants and users.
 * Provisions (or idempotently reuses) the user's WatBot workspace using their
 * existing BALLX identity/credentials, issues a single-use SSO login link, and
 * optionally attaches a Meta Embedded Signup onboarding session so the user
 * lands directly on the target WatBot screen flow.
 */
export async function POST(request: Request) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  let body: ConnectRequestBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const flow = normalizeFlow(body.flow)
  const db = supabaseAdmin()
  const idempotencyKey = request.headers.get('idempotency-key')

  return executePartnerIdempotent(
    db,
    {
      partnerSource: auth.partnerSource,
      idempotencyKey,
      endpoint: 'POST /api/partner/v1/connect',
    },
    async () => {
      const provisioned = await provisionPartnerMerchant(
        db,
        auth.partnerSource,
        body,
      )
      if (!provisioned.ok) {
        return {
          status: provisioned.status,
          body: { error: provisioned.error },
        }
      }

      const { merchant, created } = provisioned

      if (merchant.status === 'canceled') {
        return {
          status: 403,
          body: { error: 'Canceled workspace cannot start a WatBot session.' },
        }
      }

      let onboardingUrl: string | null = null
      let onboardingExpiresAt: string | null = null
      let targetRedirectPath: string

      if (flow === 'whatsapp_onboarding') {
        if (merchant.status !== 'active') {
          return {
            status: 403,
            body: { error: 'Workspace must be active to connect WhatsApp.' },
          }
        }
        const onboarding = await issuePartnerOnboardingLink(db, {
          accountId: merchant.account_id,
          partnerSource: auth.partnerSource,
          returnUrl: body.return_url,
          coexistenceDefault: body.coexistence_default,
        })
        if (!onboarding.ok) {
          return { status: 500, body: { error: onboarding.error } }
        }
        onboardingUrl = onboarding.url
        onboardingExpiresAt = onboarding.expires_at
        targetRedirectPath = onboarding.relative_path
      } else if (flow === 'settings') {
        targetRedirectPath = '/settings'
      } else {
        targetRedirectPath = sanitizePartnerRedirectPath(body.redirect_path)
      }

      const sso = await issuePartnerSsoSession(db, {
        accountId: merchant.account_id,
        userId: merchant.owner_user_id,
        redirectPath: targetRedirectPath,
      })
      if (!sso.ok) {
        return { status: 500, body: { error: sso.error } }
      }

      void logPartnerAuditEvent(db, {
        partnerSource: auth.partnerSource,
        action: 'partner.merchant.connected',
        externalMerchantId: merchant.external_merchant_id,
        accountId: merchant.account_id,
        method: 'POST',
        path: '/api/partner/v1/connect',
        statusCode: created ? 201 : 200,
        summary: `Connected merchant via ${flow} flow`,
        metadata: { flow, created, plan: merchant.plan },
      })

      return {
        status: created ? 201 : 200,
        body: {
          created,
          merchant,
          flow,
          sso_url: sso.url,
          sso_expires_at: sso.expires_at,
          redirect_path: sso.redirect_path,
          onboarding_url: onboardingUrl,
          onboarding_expires_at: onboardingExpiresAt,
        },
      }
    },
  )
}
