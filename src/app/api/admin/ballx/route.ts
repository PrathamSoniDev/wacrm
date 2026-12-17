import { NextResponse } from 'next/server'
import { requirePlatformAdmin } from '@/lib/admin/auth'
import { loadBallxAnalytics } from '@/lib/admin/ballx-analytics'
import { toErrorResponse } from '@/lib/auth/account'

function csvEscape(v: unknown): string {
  const str = v == null ? '' : String(v)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

/**
 * GET /api/admin/ballx?range=7|30|90&format=csv
 *
 * Returns comprehensive BALLX partnership analytics across all provisioned
 * merchants, revenue splits (35% Sell Tech / 65% BALLX), AI quota utilization,
 * Embedded Signup / Coexistence adoption, and partner webhook health.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin()
    const url = new URL(request.url)
    const rangeParam = url.searchParams.get('range') ?? '30'
    const format = url.searchParams.get('format')
    const days = Math.min(365, Math.max(1, Number.parseInt(rangeParam, 10) || 30))

    const summary = await loadBallxAnalytics(admin, days)

    if (format === 'csv') {
      const header = [
        'account_id',
        'external_merchant_id',
        'business_name',
        'plan',
        'status',
        'whatsapp_connected',
        'connection_method',
        'coexistence_enabled',
        'display_phone',
        'ai_used',
        'ai_limit',
        'ai_extra_credits',
        'utilization_pct',
        'leads_count',
        'conversations_count',
        'messages_window',
        'created_at',
      ].join(',')

      const lines = summary.merchants.map((m) =>
        [
          csvEscape(m.accountId),
          csvEscape(m.externalMerchantId),
          csvEscape(m.businessName),
          csvEscape(m.plan),
          csvEscape(m.status),
          csvEscape(m.whatsappConnected),
          csvEscape(m.connectionMethod),
          csvEscape(m.coexistenceEnabled),
          csvEscape(m.displayPhone),
          csvEscape(m.aiUsed),
          csvEscape(m.aiLimit),
          csvEscape(m.aiExtraCredits),
          csvEscape(m.utilizationPct),
          csvEscape(m.leadsCount),
          csvEscape(m.conversationsCount),
          csvEscape(m.messagesWindow),
          csvEscape(m.createdAt),
        ].join(','),
      )

      return new NextResponse([header, ...lines].join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="watbot-ballx-merchants-${days}d.csv"`,
        },
      })
    }

    return NextResponse.json(summary)
  } catch (err) {
    return toErrorResponse(err)
  }
}
