import type { SupabaseClient } from '@supabase/supabase-js'
import { sanitizeAuditMetadata } from '@/lib/partner/audit'

export interface PlatformEventInput {
  action: string
  targetType: string
  targetId?: string | null
  actorUserId?: string | null
  actorEmail?: string | null
  metadata?: Record<string, unknown> | null
}

/**
 * Best-effort platform-wide activity logger writing to the existing
 * `platform_activity_logs` table so Super Admins can monitor Admin, Partner,
 * AI/Tool, Billing, and WhatsApp events in one place (`/admin/logs`).
 *
 * Never throws and safely handles partial Supabase mocks in unit tests.
 */
export async function logPlatformEvent(
  db: SupabaseClient | unknown,
  input: PlatformEventInput,
): Promise<void> {
  try {
    const client = db as {
      from?: (table: string) => {
        insert?: (row: unknown) => Promise<{ error?: unknown }>
      }
    }
    if (!client || typeof client.from !== 'function') return
    const table = client.from('platform_activity_logs')
    if (!table || typeof table.insert !== 'function') return

    const metadata = sanitizeAuditMetadata({
      ...(input.metadata ?? {}),
    })

    const res = await table.insert({
      admin_user_id: input.actorUserId ?? null,
      admin_email: input.actorEmail?.trim() || 'system',
      action: input.action,
      target_type: input.targetType,
      target_id: input.targetId ?? null,
      metadata,
    })

    if (res && res.error) {
      console.warn('[platform-activity] insert failed:', res.error)
    }
  } catch (err) {
    console.warn('[platform-activity] skipped:', err)
  }
}
