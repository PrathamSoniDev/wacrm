import { beforeEach, describe, expect, it, vi } from "vitest";

const accountUpdates: Array<Record<string, unknown>> = [];
let mockExistingProfile: Record<string, unknown> | null = null;
let mockFailPrimaryTrialUpdate = false;

vi.mock("@/lib/flows/admin-client", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            ilike: () => ({
              maybeSingle: async () => ({ data: mockExistingProfile, error: null }),
            }),
            eq: () => ({
              maybeSingle: async () => ({
                data: { account_id: "acct-trial-1" },
                error: null,
              }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      if (table === "accounts") {
        return {
          update: (payload: Record<string, unknown>) => {
            accountUpdates.push(payload);
            return {
              eq: async () => {
                if (
                  mockFailPrimaryTrialUpdate &&
                  "trial_started_at" in payload
                ) {
                  return { error: { message: 'column "trial_started_at" does not exist' } };
                }
                return { error: null };
              },
            };
          },
        };
      }
      if (table === "platform_activity_logs") {
        return { insert: async () => ({ error: null }) };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    auth: {
      admin: {
        createUser: vi.fn(async () => ({
          data: { user: { id: "user-trial-1" } },
          error: null,
        })),
      },
    },
  }),
}));

const { POST } = await import("./route");

describe("POST /api/billing/trial-signup", () => {
  beforeEach(() => {
    accountUpdates.length = 0;
    mockExistingProfile = null;
    mockFailPrimaryTrialUpdate = false;
  });

  it("rejects invalid payloads with 400", async () => {
    const res = await POST(
      new Request("https://app.test/api/billing/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "A", email: "bad", password: "123" }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 409 when email already exists", async () => {
    mockExistingProfile = { id: "prof-1" };
    const res = await POST(
      new Request("https://app.test/api/billing/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Ravi Kumar",
          email: "existing@example.com",
          password: "password123",
        }),
      }),
    );
    expect(res.status).toBe(409);
  });

  it("creates a 7-day free trial workspace cleanly", async () => {
    const res = await POST(
      new Request("https://app.test/api/billing/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Ravi Kumar",
          email: "ravi-new@example.com",
          password: "password123",
          workspaceName: "Ravi Exports",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, accountId: "acct-trial-1", trialDays: 7 });
    expect(accountUpdates[0]).toMatchObject({
      name: "Ravi Exports",
      subscription_plan: "trial",
      subscription_status: "trialing",
    });
  });

  it("falls back cleanly when migration 066 columns are not yet applied", async () => {
    mockFailPrimaryTrialUpdate = true;
    const res = await POST(
      new Request("https://app.test/api/billing/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Ananya Shah",
          email: "ananya-fallback@example.com",
          password: "password123",
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(accountUpdates).toHaveLength(2);
    expect(accountUpdates[1]).toMatchObject({
      subscription_plan: "trial",
      subscription_status: "active",
    });
  });
});
