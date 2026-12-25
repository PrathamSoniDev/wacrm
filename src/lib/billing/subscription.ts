export const TRIAL_DURATION_DAYS = 7;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const DEFAULT_SUPER_ADMIN_EMAILS = ['sonipratham217@gmail.com'] as const;

export interface AccountBillingFields {
  partner_source?: string | null;
  subscription_plan?: string | null;
  subscription_status?: string | null;
  subscription_starts_at?: string | null;
  subscription_ends_at?: string | null;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
}

export type AccessStateKind =
  | 'active'
  | 'trialing'
  | 'trial_expired'
  | 'subscription_expired'
  | 'partner_managed'
  | 'super_admin';

export interface SubscriptionAccessState {
  status: AccessStateKind;
  blocked: boolean;
  isTrial: boolean;
  daysRemaining: number | null;
  hoursRemaining: number | null;
  expiresAt: string | null;
}

export function computeTrialPeriod(
  fromDate: Date = new Date(),
  days: number = TRIAL_DURATION_DAYS,
): { startsAt: string; endsAt: string } {
  const start = new Date(fromDate.getTime());
  const end = new Date(fromDate.getTime() + days * DAY_MS);
  return {
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
  };
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if ((DEFAULT_SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized)) {
    return true;
  }
  const envList = (process.env.PLATFORM_SUPER_ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return envList.includes(normalized);
}

function parseIsoMs(iso?: string | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Evaluates whether a workspace account currently has active platform access.
 *
 * Precedence:
 *  1. Super Admins are never blocked.
 *  2. Partner-managed accounts (e.g., BALLX Mercado Pago lifecycle) bypass core trial blocking.
 *  3. Trial accounts (`subscription_status === 'trialing'` or `subscription_plan === 'trial'`)
 *     are allowed until `trial_ends_at ?? subscription_ends_at`, then hard-blocked.
 *  4. Explicitly `'expired'` / `'cancelled'` or past-due `'active'` annual subscriptions
 *     are hard-blocked.
 *  5. Legacy accounts with no expiry timestamp remain `'active'`.
 */
export function evaluateAccountAccess(
  account: AccountBillingFields | null | undefined,
  opts?: { isSuperAdmin?: boolean; userEmail?: string | null; now?: Date },
): SubscriptionAccessState {
  if (opts?.isSuperAdmin || isSuperAdminEmail(opts?.userEmail)) {
    return {
      status: 'super_admin',
      blocked: false,
      isTrial: false,
      daysRemaining: null,
      hoursRemaining: null,
      expiresAt: null,
    };
  }

  if (!account) {
    return {
      status: 'active',
      blocked: false,
      isTrial: false,
      daysRemaining: null,
      hoursRemaining: null,
      expiresAt: null,
    };
  }

  if (account.partner_source) {
    return {
      status: 'partner_managed',
      blocked: false,
      isTrial: false,
      daysRemaining: null,
      hoursRemaining: null,
      expiresAt: account.subscription_ends_at ?? null,
    };
  }

  const nowMs = (opts?.now ?? new Date()).getTime();
  const plan = (account.subscription_plan ?? '').toLowerCase();
  const subStatus = (account.subscription_status ?? '').toLowerCase();
  const isTrial = subStatus === 'trialing' || plan === 'trial';

  if (isTrial) {
    const endIso = account.trial_ends_at ?? account.subscription_ends_at ?? null;
    const endMs = parseIsoMs(endIso);
    if (endMs !== null && nowMs >= endMs) {
      return {
        status: 'trial_expired',
        blocked: true,
        isTrial: true,
        daysRemaining: 0,
        hoursRemaining: 0,
        expiresAt: endIso,
      };
    }
    if (endMs !== null) {
      const remainingMs = Math.max(0, endMs - nowMs);
      return {
        status: 'trialing',
        blocked: false,
        isTrial: true,
        daysRemaining: Math.max(1, Math.ceil(remainingMs / DAY_MS)),
        hoursRemaining: Math.max(1, Math.ceil(remainingMs / HOUR_MS)),
        expiresAt: endIso,
      };
    }
    return {
      status: 'trialing',
      blocked: false,
      isTrial: true,
      daysRemaining: TRIAL_DURATION_DAYS,
      hoursRemaining: TRIAL_DURATION_DAYS * 24,
      expiresAt: null,
    };
  }

  if (subStatus === 'expired' || subStatus === 'cancelled') {
    return {
      status: 'subscription_expired',
      blocked: true,
      isTrial: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      expiresAt: account.subscription_ends_at ?? null,
    };
  }

  const subEndIso = account.subscription_ends_at ?? null;
  const subEndMs = parseIsoMs(subEndIso);
  if (subEndMs !== null && nowMs >= subEndMs) {
    return {
      status: 'subscription_expired',
      blocked: true,
      isTrial: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      expiresAt: subEndIso,
    };
  }

  return {
    status: 'active',
    blocked: false,
    isTrial: false,
    daysRemaining: subEndMs !== null ? Math.max(1, Math.ceil((subEndMs - nowMs) / DAY_MS)) : null,
    hoursRemaining: null,
    expiresAt: subEndIso,
  };
}
