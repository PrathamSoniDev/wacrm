import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, UnauthorizedError } from "@/lib/auth/account";

let mockUser: {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
} | null = null;
let mockProfile: { is_suspended?: boolean } | null = null;
let mockAdminRow: { role: string; is_active: boolean } | null = null;
const upsertSpy = vi.fn().mockResolvedValue({ error: null });
const insertSpy = vi.fn().mockResolvedValue({ error: null });

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: mockUser }, error: null }),
    },
  }),
}));

vi.mock("@/lib/flows/admin-client", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockProfile, error: null }),
            }),
          }),
        };
      }
      if (table === "platform_admins") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockAdminRow, error: null }),
            }),
          }),
          upsert: (...args: unknown[]) => upsertSpy(...args),
        };
      }
      if (table === "platform_activity_logs") {
        return {
          insert: (...args: unknown[]) => insertSpy(...args),
        };
      }
      return {};
    },
  }),
}));

const { getPlatformAdmin, requirePlatformAdmin, sanitizeAuditMetadata } =
  await import("./auth");

describe("platform admin auth", () => {
  const origIds = process.env.PLATFORM_SUPER_ADMIN_USER_IDS;
  const origEmails = process.env.PLATFORM_SUPER_ADMIN_EMAILS;

  beforeEach(() => {
    mockUser = null;
    mockProfile = null;
    mockAdminRow = null;
    delete process.env.PLATFORM_SUPER_ADMIN_USER_IDS;
    delete process.env.PLATFORM_SUPER_ADMIN_EMAILS;
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (origIds === undefined) delete process.env.PLATFORM_SUPER_ADMIN_USER_IDS;
    else process.env.PLATFORM_SUPER_ADMIN_USER_IDS = origIds;
    if (origEmails === undefined) delete process.env.PLATFORM_SUPER_ADMIN_EMAILS;
    else process.env.PLATFORM_SUPER_ADMIN_EMAILS = origEmails;
  });

  it("throws UnauthorizedError when signed out", async () => {
    await expect(requirePlatformAdmin()).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("throws ForbiddenError for ordinary workspace users", async () => {
    mockUser = { id: "user-1", email: "user@example.com", email_confirmed_at: "2026-01-01" };
    await expect(requirePlatformAdmin()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns active platform_admins row", async () => {
    mockUser = { id: "admin-1", email: "admin@watbot.test", email_confirmed_at: "2026-01-01" };
    mockAdminRow = { role: "super_admin", is_active: true };
    const ctx = await requirePlatformAdmin("super_admin");
    expect(ctx.userId).toBe("admin-1");
    expect(ctx.role).toBe("super_admin");
  });

  it("blocks support_admin from super_admin-only operations", async () => {
    mockUser = { id: "support-1", email: "support@watbot.test", email_confirmed_at: "2026-01-01" };
    mockAdminRow = { role: "support_admin", is_active: true };
    await expect(requirePlatformAdmin("super_admin")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("rejects suspended platform admin profiles", async () => {
    mockUser = { id: "admin-1", email: "admin@watbot.test", email_confirmed_at: "2026-01-01" };
    mockProfile = { is_suspended: true };
    mockAdminRow = { role: "super_admin", is_active: true };
    expect(await getPlatformAdmin()).toBeNull();
  });

  it("bootstraps via PLATFORM_SUPER_ADMIN_EMAILS only when email is verified", async () => {
    process.env.PLATFORM_SUPER_ADMIN_EMAILS = "boss@selltechindproductions.in";

    // Unverified email must NOT bootstrap
    mockUser = { id: "u1", email: "boss@selltechindproductions.in", email_confirmed_at: null };
    expect(await getPlatformAdmin()).toBeNull();
    expect(upsertSpy).not.toHaveBeenCalled();

    // Verified email bootstraps cleanly
    mockUser = {
      id: "u1",
      email: "boss@selltechindproductions.in",
      email_confirmed_at: "2026-01-01T00:00:00Z",
    };
    const ctx = await getPlatformAdmin();
    expect(ctx?.role).toBe("super_admin");
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(insertSpy).toHaveBeenCalledTimes(1);
  });

  it("redacts sensitive keys in audit metadata", () => {
    const cleaned = sanitizeAuditMetadata({
      reason: "policy violation",
      access_token: "secret-123",
      nested: { password: "pw", count: 3 },
    });
    expect(cleaned).toEqual({
      reason: "policy violation",
      access_token: "[REDACTED]",
      nested: { password: "[REDACTED]", count: 3 },
    });
  });
});
