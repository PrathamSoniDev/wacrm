import { NextResponse } from 'next/server'
import { requirePlatformAdmin } from '@/lib/admin/auth'
import { toErrorResponse } from '@/lib/auth/account'

function csvEscape(v: unknown): string {
  const str = v == null ? '' : String(v)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

interface PartnerAuditRow {
  id: string
  admin_user_id: string | null
  admin_email: string | null
  action: string
  target_type: string
  target_id: string | null
  metadata: Record<string, unknown> | null
  created_at: string
}

/**
 * GET /api/admin/ballx/audit-logs?range=30&action=&merchant=&search=&limit=150&format=csv
 *
 * Returns immutable partner audit logs recorded from `partner.*` actions in
 * `platform_activity_logs` for the Super Admin Partner Dashboard.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin()
    const url = new URL(request.url)
    const rangeParam = url.searchParams.get('range') ?? '30'
    const days = Math.min(365, Math.max(1, Number.parseInt(rangeParam, 10) || 30))
    const actionFilter = url.searchParams.get('action')?.trim().toLowerCase() ?? ''
    const merchantFilter = url.searchParams.get('merchant')?.trim().toLowerCase() ?? ''
    const searchFilter = url.searchParams.get('search')?.trim().toLowerCase() ?? ''
    const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '150', 10)
    const limit = Math.min(500, Math.max(1, Number.isFinite(limitParam) ? limitParam : 150))
    const format = url.searchParams.get('format')?.trim().toLowerCase() ?? ''

    const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString()

    const { data, error } = await admin
      .from('platform_activity_logs')
      .select(
        'id, admin_user_id, admin_email, action, target_type, target_id, metadata, created_at',
      )
      .like('action', 'partner.%')
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .limit(500)

    if (error) {
      console.error('[GET /api/admin/ballx/audit-logs] query error:', error)
      return NextResponse.json(
        { error: 'Failed to load partner audit logs.' },
        { status: 500 },
      )
    }

    const allRows = ((data ?? []) as PartnerAuditRow[]).map((row) => ({
      ...row,
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? row.metadata
          : {},
    }))

    const availableActions = Array.from(new Set(allRows.map((r) => r.action))).sort()
    const availableMerchants = Array.from(
      new Set(
        allRows
          .map((r) => {
            const ext = r.metadata.external_merchant_id
            return typeof ext === 'string' && ext.trim()
              ? ext.trim()
              : (r.target_id?.trim() ?? '')
          })
          .filter(Boolean),
      ),
    ).sort()

    const filtered = allRows.filter((row) => {
      if (actionFilter) {
        const lowerAction = row.action.toLowerCase()
        if (lowerAction !== actionFilter && !lowerAction.startsWith(`${actionFilter}.`)) {
          return false
        }
      }

      if (merchantFilter) {
        const ext = String(row.metadata.external_merchant_id ?? '').toLowerCase()
        const target = String(row.target_id ?? '').toLowerCase()
        const acct = String(row.metadata.account_id ?? '').toLowerCase()
        if (ext !== merchantFilter && target !== merchantFilter && acct !== merchantFilter) {
          return false
        }
      }

      if (searchFilter) {
        const haystack = [
          row.action,
          row.target_id ?? '',
          row.admin_email ?? '',
          String(row.metadata.summary ?? ''),
          String(row.metadata.path ?? ''),
          String(row.metadata.external_merchant_id ?? ''),
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(searchFilter)) return false
      }

      return true
    })

    const sliced = filtered.slice(0, limit)

    if (format === 'csv') {
      const header = [
        'created_at',
        'actor',
        'action',
        'merchant_id',
        'method',
        'status_code',
        'path',
        'summary',
        'metadata',
      ].join(',')

      const lines = sliced.map((r) =>
        [
          csvEscape(r.created_at),
          csvEscape(r.admin_email ?? ''),
          csvEscape(r.action),
          csvEscape(r.metadata.external_merchant_id ?? r.target_id ?? ''),
          csvEscape(r.metadata.method ?? ''),
          csvEscape(r.metadata.status_code ?? ''),
          csvEscape(r.metadata.path ?? ''),
          csvEscape(r.metadata.summary ?? ''),
          csvEscape(JSON.stringify(r.metadata)),
        ].join(','),
      )

      return new NextResponse([header, ...lines].join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="watbot-partner-audit-logs-${days}d.csv"`,
        },
      })
    }

    return NextResponse.json({
      logs: sliced,
      total: filtered.length,
      availableActions,
      availableMerchants,
      rangeDays: days,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
