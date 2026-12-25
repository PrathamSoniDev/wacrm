// ============================================================
// Server-side account context — for API routes and server
// components. Reads the caller's profile + account in one round
// trip and verifies role and subscription/trial access on demand.
// ============================================================

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import {
  evaluateAccountAccess,
  isSuperAdminEmail,
  type AccountBillingFields,
  type SubscriptionAccessState,
} from "@/lib/billing/subscription";
import { hasMinRole, isAccountRole, type AccountRole } from "./roles";
import { getT } from "@/lib/i18n/translate";

const t = getT("LibErrors.auth");

// ------------------------------------------------------------
// Errors
// ------------------------------------------------------------

export class UnauthorizedError extends Error {
  readonly status = 401 as const;
  constructor(message = t("unauthorized")) {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403 as const;
  constructor(message = t("forbidden")) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class SubscriptionExpiredError extends Error {
  readonly status = 402 as const;
  readonly code: "trial_expired" | "subscription_expired";
  constructor(
    code: "trial_expired" | "subscription_expired",
    message = code === "trial_expired"
      ? "Your 7-day free trial has ended. Please renew your Annual Plan to continue."
      : "Your subscription has expired. Please renew your Annual Plan to continue.",
  ) {
    super(message);
    this.name = "SubscriptionExpiredError";
    this.code = code;
  }
}

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof SubscriptionExpiredError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status },
    );
  }
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[toErrorResponse] uncategorized error:", err);
  return NextResponse.json({ error: t("internal") }, { status: 500 });
}

// ------------------------------------------------------------
// Account context
// ------------------------------------------------------------

export interface AccountContext {
  /** Supabase SSR client, RLS scoped to the calling user. */
  supabase: SupabaseClient;
  /** `auth.uid()` for the caller. Always defined when this resolves. */
  userId: string;
  /** Caller's account_id from their profile row. */
  accountId: string;
  /** Caller's role within their account. */
  role: AccountRole;
  /** Lightweight account meta — id + name. */
  account: { id: string; name: string };
  /** Evaluated subscription / 7-day free trial access state. */
  subscription: SubscriptionAccessState;
}

export interface GetAccountOptions {
  /**
   * When true, allows callers whose 7-day trial or annual subscription
   * has expired (e.g. renewal checkout endpoints and `/api/account`).
   */
  allowExpired?: boolean;
}

export async function getCurrentAccount(
  options?: GetAccountOptions,
): Promise<AccountContext> {
  const supabase = await createClient();

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();
  if (userErr || !user) {
    throw new UnauthorizedError();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("account_id, account_role, is_suspended")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[getCurrentAccount] profile fetch error:", error);
    throw new ForbiddenError(t("loadContext"));
  }
  if (!data || !data.account_id || !data.account_role) {
    throw new ForbiddenError(t("notLinked"));
  }
  if ((data as { is_suspended?: boolean | null }).is_suspended === true) {
    throw new ForbiddenError("Your user account is currently suspended.");
  }
  if (!isAccountRole(data.account_role)) {
    throw new ForbiddenError(`Unknown account role: ${data.account_role}`);
  }

  // Plain point lookup by id (never an embedded FK join — guards #294).
  const { data: account, error: accountErr } = await supabase
    .from("accounts")
    .select(
      "id, name, status, partner_source, subscription_plan, subscription_status, subscription_starts_at, subscription_ends_at",
    )
    .eq("id", data.account_id)
    .maybeSingle();

  if (accountErr) {
    console.error("[getCurrentAccount] account fetch error:", accountErr);
    throw new ForbiddenError(t("loadContext"));
  }
  if (!account) {
    throw new ForbiddenError(t("notLinked"));
  }
  if ((account as { status?: string | null }).status === "suspended") {
    throw new ForbiddenError("This workspace is currently suspended.");
  }

  const billingFields = account as unknown as AccountBillingFields;
  const userEmail = (user as { email?: string | null }).email ?? null;
  const subscription = evaluateAccountAccess(billingFields, { userEmail });

  if (subscription.blocked && !options?.allowExpired) {
    // Only hit platform_admins lookup when a non-env-email user would be blocked.
    if (!isSuperAdminEmail(userEmail)) {
      let isPlatformAdmin = false;
      try {
        const { supabaseAdmin } = await import("@/lib/flows/admin-client");
        const { data: adminRow } = await supabaseAdmin()
          .from("platform_admins")
          .select("is_active")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .maybeSingle();
        isPlatformAdmin = Boolean(adminRow?.is_active);
      } catch {
        isPlatformAdmin = false;
      }

      if (!isPlatformAdmin) {
        throw new SubscriptionExpiredError(
          subscription.status === "trial_expired"
            ? "trial_expired"
            : "subscription_expired",
        );
      }
    }
  }

  return {
    supabase,
    userId: user.id,
    accountId: data.account_id,
    role: data.account_role,
    account: { id: account.id, name: account.name },
    subscription,
  };
}

export async function requireRole(
  min: AccountRole,
  options?: GetAccountOptions,
): Promise<AccountContext> {
  const ctx = await getCurrentAccount(options);
  if (!hasMinRole(ctx.role, min)) {
    throw new ForbiddenError(
      t("requiresRole", { min: t(`roleNames.${min}`) }),
    );
  }
  return ctx;
}
