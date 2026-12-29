import { NextResponse } from 'next/server'
import {
  ForbiddenError,
  UnauthorizedError,
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { logPlatformEvent } from '@/lib/admin/activity'
import {
  completeEmbeddedSignupForAccount,
  EmbeddedSignupError,
  getEmbeddedSignupPublicConfig,
} from '@/lib/whatsapp/embedded-signup'

/**
 * GET /api/whatsapp/embedded-signup
 *
 * Returns client-safe Meta Embedded Signup configuration so Settings → WhatsApp
 * knows whether 1-click Embedded Signup is enabled in this environment.
 */
export async function GET() {
  try {
    await getCurrentAccount()
    const cfg = getEmbeddedSignupPublicConfig()
    return NextResponse.json({
      enabled: cfg.enabled,
      app_id: cfg.appId,
      config_id: cfg.configId,
      sdk_version: cfg.sdkVersion,
      hosted_url: cfg.hostedUrl,
    })
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error)
    }
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}

/**
 * POST /api/whatsapp/embedded-signup
 *
 * Core WatBot endpoint for admin users connecting a WhatsApp Business number
 * via Meta Embedded Signup (Cloud API or Coexistence).
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')

    const rl = checkRateLimit(
      `whatsapp-embedded-signup:${userId}`,
      RATE_LIMITS.whatsappAdmin,
    )
    if (!rl.success) return rateLimitResponse(rl)

    let body: {
      code?: string
      waba_id?: string | null
      phone_number_id?: string | null
      coexistence?: boolean
      pin?: string | null
      redirect_uri?: string
    }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const adminDb = supabaseAdmin()
    const result = await completeEmbeddedSignupForAccount({
      db: adminDb,
      accountId,
      actorUserId: userId,
      code: body.code ?? '',
      wabaId: body.waba_id ?? null,
      phoneNumberId: body.phone_number_id ?? null,
      coexistence: body.coexistence === true,
      pin: body.pin ?? null,
      redirectUri: body.redirect_uri,
    })

    if (result.saved) {
      void logPlatformEvent(adminDb, {
        action: 'whatsapp.embedded_signup.completed',
        targetType: 'account',
        targetId: accountId,
        actorUserId: userId,
        metadata: { coexistence: body.coexistence === true },
      })
    }

    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error)
    }
    if (error instanceof EmbeddedSignupError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          meta: error.meta ?? null,
        },
        { status: error.status },
      )
    }
    console.error('Error in POST /api/whatsapp/embedded-signup:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}
