import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { ForbiddenError, UnauthorizedError } from "@/lib/auth/account";

export type PlatformAdminRole = "super_admin" | "support_admin";

export interface PlatformAdminContext {
  userId: string;
  email: string | null;
  role: PlatformAdminRole;
  admin: SupabaseClient;
}

const SENSITIVE_METADATA_KEY_RE =
  /token|secret|password|api_key|apikey|authorization|cookie|message_text|content_text|access_token|verify_token/i;

function parseCsvEnv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Strips sensitive credential or customer message keys before persisting audit metadata.
 */
export function sanitizeAuditMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!metadata) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_METADATA_KEY_RE.test(key)) {
      cleaned[key] = "[REDACTED]";
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      cleaned[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/**
 * Appends an entry to `platform_activity_logs`. Best-effort so audit logging
 * failures never crash read paths, though write routes invoke it explicitly.
 */
export async function logAdminAction(params: {
  adminUserId: string;
  adminEmail: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = supabaseAdmin();
    await admin.from("platform_activity_logs").insert({
      admin_user_id: params.adminUserId,
      admin_email: params.adminEmail,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      metadata: sanitizeAuditMetadata(params.metadata),
    });
  } catch (err) {
    console.error("[admin/audit] failed to write platform_activity_logs:", err);
  }
}

function isBootstrappedSuperAdmin(user: {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
}): boolean {
  const allowedIds = parseCsvEnv(process.env.PLATFORM_SUPER_ADMIN_USER_IDS);
  if (allowedIds.includes(user.id)) {
    return true;
  }

  const allowedEmails = parseCsvEnv(
    process.env.PLATFORM_SUPER_ADMIN_EMAILS,
  ).map((e) => e.toLowerCase());

  if (
    allowedEmails.length > 0 &&
    user.email &&
    user.email_confirmed_at &&
    allowedEmails.includes(user.email.trim().toLowerCase())
  ) {
    return true;
  }

  return false;
}

/**
 * Resolves the active platform-admin context for the current authenticated user.
 * Returns `null` when signed out or when the user is not an active platform admin.
 */
export async function getPlatformAdmin(): Promise<PlatformAdminContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();

  if (userErr || !user) return null;

  const admin = supabaseAdmin();

  // Suspended profiles cannot exercise platform admin permissions.
  const { data: profile } = await admin
    .from("profiles")
    .select("is_suspended")
    .eq("user_id", user.id)
    .maybeSingle();

  if ((profile as { is_suspended?: boolean } | null)?.is_suspended === true) {
    return null;
  }

  const { data: row, error } = await admin
    .from("platform_admins")
    .select("role, is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[getPlatformAdmin] lookup error:", error);
    return null;
  }

  if (row) {
    if (!row.is_active) return null;
    const role: PlatformAdminRole =
      row.role === "support_admin" ? "support_admin" : "super_admin";
    return {
      userId: user.id,
      email: user.email ?? null,
      role,
      admin,
    };
  }

  // Safe initial bootstrap via server-only environment variables.
  if (isBootstrappedSuperAdmin(user)) {
    const { error: upsertErr } = await admin.from("platform_admins").upsert(
      {
        user_id: user.id,
        role: "super_admin",
        is_active: true,
        notes: "Bootstrapped via environment configuration",
      },
      { onConflict: "user_id" },
    );

    if (upsertErr) {
      console.error("[getPlatformAdmin] bootstrap upsert failed:", upsertErr);
      return null;
    }

    await logAdminAction({
      adminUserId: user.id,
      adminEmail: user.email ?? null,
      action: "platform_admin.bootstrapped",
      targetType: "user",
      targetId: user.id,
      metadata: { source: "env_bootstrap" },
    });

    return {
      userId: user.id,
      email: user.email ?? null,
      role: "super_admin",
      admin,
    };
  }

  return null;
}

/**
 * Server-side guard for Super Admin API routes and operations.
 */
export async function requirePlatformAdmin(
  minRole: PlatformAdminRole = "support_admin",
): Promise<PlatformAdminContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();

  if (userErr || !user) {
    throw new UnauthorizedError();
  }

  const ctx = await getPlatformAdmin();
  if (!ctx) {
    throw new ForbiddenError("Platform Super Admin access required");
  }

  if (minRole === "super_admin" && ctx.role !== "super_admin") {
    throw new ForbiddenError("Super Admin privileges required for this action");
  }

  return ctx;
}
