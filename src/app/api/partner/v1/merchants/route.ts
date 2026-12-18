import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  executePartnerIdempotent,
} from '@/lib/partner/auth'
import {
  provisionPartnerMerchant,
  type ProvisionPartnerMerchantInput,
} from '@/lib/partner/provision-merchant'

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

  let body: ProvisionPartnerMerchantInput
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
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
      const result = await provisionPartnerMerchant(
        db,
        auth.partnerSource,
        body,
      )
      if (!result.ok) {
        return { status: result.status, body: { error: result.error } }
      }
      return {
        status: result.status,
        body: {
          created: result.created,
          merchant: result.merchant,
        },
      }
    },
  )
}
