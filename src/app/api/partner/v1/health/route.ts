import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { authenticatePartnerRequest } from '@/lib/partner/auth'

/**
 * GET /api/partner/v1/health
 *
 * Authenticated Partner API diagnostics endpoint called by the WordPress
 * plugin ("Testar Conexão") to verify route deployment, API key validity,
 * Gemini provisioning, Supabase migration 064 readiness, and whether the
 * internal BALLX assistant workspace already exists.
 *
 * Never exposes secrets, keys, or raw database error details.
 */
export async function GET(request: Request) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const merchantId =
    url.searchParams.get('merchant_id')?.trim() || 'ballx-store-main'

  const geminiConfigured = Boolean(
    process.env.PLATFORM_GEMINI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim(),
  )

  let dbReady = false
  let assistantProvisioned = false

  try {
    const db = supabaseAdmin()
    const probe = await db
      .from('accounts')
      .select('id, partner_source, external_merchant_id')
      .eq('partner_source', auth.partnerSource)
      .limit(1)

    if (!probe.error) {
      dbReady = true
      const assistant = await db
        .from('accounts')
        .select('id')
        .eq('partner_source', auth.partnerSource)
        .eq('external_merchant_id', merchantId)
        .limit(1)
        .maybeSingle()

      if (!assistant.error && assistant.data) {
        assistantProvisioned = true
      }
    }
  } catch {
    dbReady = false
    assistantProvisioned = false
  }

  return NextResponse.json({
    ok: true,
    service: 'watbot-partner-api',
    version: '2.0.0',
    partner: auth.partnerSource,
    gemini_configured: geminiConfigured,
    db_ready: dbReady,
    assistant_provisioned: assistantProvisioned,
    timestamp: new Date().toISOString(),
  })
}
