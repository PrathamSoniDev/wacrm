import type { SupabaseClient } from '@supabase/supabase-js'

const CART_TTL_MS = 48 * 60 * 60 * 1000
const MAX_FALLBACK_ENTRIES = 50

export interface CartSessionContext {
  db: SupabaseClient
  accountId: string
  sessionKey: string
}

interface FallbackEntry {
  cart_code: string
  expires_at: string
  updated_at: string
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false
  if (err.code === '42P01' || err.code === 'PGRST205') return true
  const msg = (err.message ?? '').toLowerCase()
  return msg.includes('partner_cart_sessions') && (msg.includes('does not exist') || msg.includes('schema cache'))
}

function fallbackMapKey(sessionKey: string, vendorId: number): string {
  return `${vendorId}:${sessionKey}`
}

async function readFallbackMap(
  db: SupabaseClient,
  accountId: string,
): Promise<{ partnerConfig: Record<string, unknown>; entries: Record<string, FallbackEntry> }> {
  const { data } = await db
    .from('accounts')
    .select('partner_config')
    .eq('id', accountId)
    .maybeSingle()

  const partnerConfig =
    data?.partner_config &&
    typeof data.partner_config === 'object' &&
    !Array.isArray(data.partner_config)
      ? ({ ...(data.partner_config as Record<string, unknown>) })
      : {}

  const rawEntries = partnerConfig._cart_sessions
  const entries =
    rawEntries && typeof rawEntries === 'object' && !Array.isArray(rawEntries)
      ? ({ ...(rawEntries as Record<string, FallbackEntry>) })
      : {}

  return { partnerConfig, entries }
}

async function writeFallbackMap(
  db: SupabaseClient,
  accountId: string,
  partnerConfig: Record<string, unknown>,
  entries: Record<string, FallbackEntry>,
): Promise<void> {
  const nowMs = Date.now()
  // Prune expired and enforce LRU cap
  const live = Object.entries(entries)
    .filter(([, v]) => v && typeof v.cart_code === 'string' && Date.parse(v.expires_at) > nowMs)
    .sort((a, b) => Date.parse(b[1].updated_at) - Date.parse(a[1].updated_at))
    .slice(0, MAX_FALLBACK_ENTRIES)

  const pruned: Record<string, FallbackEntry> = {}
  for (const [k, v] of live) {
    pruned[k] = v
  }

  await db
    .from('accounts')
    .update({
      partner_config: {
        ...partnerConfig,
        _cart_sessions: pruned,
      },
    })
    .eq('id', accountId)
}

/**
 * Retrieves the active BALLX Carrinho Bot 1.1.0 cart code for a chat session.
 * Zero-downtime: tries `partner_cart_sessions` first, falling back cleanly
 * to `accounts.partner_config._cart_sessions` if migration 065 isn't applied yet.
 */
export async function getActiveCartCode(
  db: SupabaseClient,
  accountId: string,
  sessionKey: string,
  vendorId: number,
): Promise<string> {
  if (!accountId || !sessionKey || vendorId <= 0) return ''
  try {
    const { data, error } = await db
      .from('partner_cart_sessions')
      .select('cart_code, expires_at')
      .eq('account_id', accountId)
      .eq('session_key', sessionKey)
      .eq('vendor_id', vendorId)
      .maybeSingle()

    if (!error) {
      if (!data?.cart_code) return ''
      if (Date.parse(String(data.expires_at)) <= Date.now()) {
        await clearActiveCartCode(db, accountId, sessionKey, vendorId)
        return ''
      }
      return String(data.cart_code)
    }

    if (!isMissingTableError(error)) {
      return ''
    }

    const { entries } = await readFallbackMap(db, accountId)
    const entry = entries[fallbackMapKey(sessionKey, vendorId)]
    if (!entry?.cart_code || Date.parse(entry.expires_at) <= Date.now()) {
      return ''
    }
    return entry.cart_code
  } catch {
    return ''
  }
}

export async function saveActiveCartCode(
  db: SupabaseClient,
  accountId: string,
  sessionKey: string,
  vendorId: number,
  cartCode: string,
): Promise<void> {
  const code = cartCode.trim()
  if (!accountId || !sessionKey || vendorId <= 0 || !code) return

  const nowIso = new Date().toISOString()
  const expiresAt = new Date(Date.now() + CART_TTL_MS).toISOString()

  try {
    const { error } = await db.from('partner_cart_sessions').upsert(
      {
        account_id: accountId,
        session_key: sessionKey,
        vendor_id: vendorId,
        cart_code: code,
        expires_at: expiresAt,
        updated_at: nowIso,
      },
      { onConflict: 'account_id,session_key,vendor_id' },
    )

    if (!error || !isMissingTableError(error)) {
      return
    }

    const { partnerConfig, entries } = await readFallbackMap(db, accountId)
    entries[fallbackMapKey(sessionKey, vendorId)] = {
      cart_code: code,
      expires_at: expiresAt,
      updated_at: nowIso,
    }
    await writeFallbackMap(db, accountId, partnerConfig, entries)
  } catch {
    // Non-fatal: chat continues cleanly even if session persistence fails
  }
}

export async function clearActiveCartCode(
  db: SupabaseClient,
  accountId: string,
  sessionKey: string,
  vendorId: number,
): Promise<void> {
  if (!accountId || !sessionKey || vendorId <= 0) return
  try {
    const { error } = await db
      .from('partner_cart_sessions')
      .delete()
      .eq('account_id', accountId)
      .eq('session_key', sessionKey)
      .eq('vendor_id', vendorId)

    if (!error || !isMissingTableError(error)) {
      return
    }

    const { partnerConfig, entries } = await readFallbackMap(db, accountId)
    const key = fallbackMapKey(sessionKey, vendorId)
    if (key in entries) {
      delete entries[key]
      await writeFallbackMap(db, accountId, partnerConfig, entries)
    }
  } catch {
    // Non-fatal
  }
}
