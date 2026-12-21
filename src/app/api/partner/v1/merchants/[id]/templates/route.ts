import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/templates
 *
 * Lists WhatsApp message templates for inside-BALLX Campaigns UI.
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('message_templates')
    .select('id, name, language, category, status, body_text, updated_at')
    .eq('account_id', account.id)
    .order('updated_at', { ascending: false })
    .limit(100)

  if (error) {
    return NextResponse.json(
      { error: 'Failed to list templates.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ templates: data ?? [] })
}
