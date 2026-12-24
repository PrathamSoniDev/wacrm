import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { seedBallxBillingTemplates } from '@/lib/partner/ballx-billing-templates'

type Params = { params: Promise<{ id: string }> }

/**
 * POST /api/partner/v1/merchants/[id]/templates/seed-ballx
 *
 * Ensures the 6 exact BALLX billing UTILITY templates (pt_BR) exist on
 * the workspace's connected Meta WABA and returns per-template status.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const output = await seedBallxBillingTemplates(db, account.id)
  if (!output.ok && output.results.length === 0) {
    return NextResponse.json(
      { ok: false, error: output.error ?? 'Failed to seed billing templates.', templates: [] },
      { status: 400 },
    )
  }

  return NextResponse.json({
    ok: output.ok,
    templates: output.results,
  })
}
