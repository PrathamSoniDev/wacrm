import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { createClient } from '@/lib/supabase/server'
import { hashPartnerToken } from '@/lib/partner/auth'

/**
 * GET /auth/partner-sso?token=...
 *
 * Atomically consumes a 1-time partner SSO token issued by
 * `POST /api/partner/v1/merchants/[id]/sso`, establishes a standard
 * Supabase Auth session cookie via admin magiclink + `verifyOtp`, and
 * redirects to the safe workspace path.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const rawToken = url.searchParams.get('token')?.trim() ?? ''

  const loginErrorUrl = (reason: string) => {
    const dest = new URL('/login', url.origin)
    dest.searchParams.set('error', reason)
    return NextResponse.redirect(dest)
  }

  if (!rawToken) {
    return loginErrorUrl('missing_sso_token')
  }

  const db = supabaseAdmin()
  const nowIso = new Date().toISOString()
  const tokenHash = hashPartnerToken(rawToken)

  // Atomic claim so a token can never be redeemed twice under concurrent clicks
  const { data: claimed, error: claimErr } = await db
    .from('partner_sso_tokens')
    .update({ consumed_at: nowIso })
    .eq('token_hash', tokenHash)
    .is('consumed_at', null)
    .gt('expires_at', nowIso)
    .select('id, user_id, account_id, redirect_path')
    .maybeSingle()

  if (claimErr || !claimed) {
    return loginErrorUrl('invalid_or_expired_sso_token')
  }

  const { data: userRes, error: userErr } = await db.auth.admin.getUserById(
    claimed.user_id as string,
  )
  const email = userRes?.user?.email
  if (userErr || !email) {
    return loginErrorUrl('sso_user_not_found')
  }

  const { data: linkData, error: linkErr } = await db.auth.admin.generateLink({
    type: 'magiclink',
    email,
  })
  const otpTokenHash = linkData?.properties?.hashed_token
  if (linkErr || !otpTokenHash) {
    return loginErrorUrl('sso_session_failed')
  }

  const supabase = await createClient()
  const { error: verifyErr } = await supabase.auth.verifyOtp({
    token_hash: otpTokenHash,
    type: 'magiclink',
  })
  if (verifyErr) {
    return loginErrorUrl('sso_verify_failed')
  }

  const rawPath = String(claimed.redirect_path || '/dashboard')
  const safePath =
    rawPath.startsWith('/') && !rawPath.startsWith('//') ? rawPath : '/dashboard'

  return NextResponse.redirect(new URL(safePath, url.origin))
}
