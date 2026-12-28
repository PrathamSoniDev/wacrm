import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const orderUpdateCalls: Array<Record<string, unknown>> = [];
const accountUpdateCalls: Array<Record<string, unknown>> = [];
const auditInserts: Array<Record<string, unknown>> = [];

let mockOrderRow: Record<string, unknown> | null = null;
let mockCreateUserResult: { data: { user: { id: string } | null }; error: { message: string } | null } = {
  data: { user: { id: "user-123" } },
  error: null,
};
let mockProfileRow: Record<string, unknown> | null = { account_id: "acct-123" };

vi.mock("@/lib/flows/admin-client", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "subscription_orders") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockOrderRow, error: null }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            orderUpdateCalls.push(payload);
            return { eq: async () => ({ error: null }) };
          },
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockProfileRow, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      if (table === "accounts") {
        return {
          update: (payload: Record<string, unknown>) => {
            accountUpdateCalls.push(payload);
            return { eq: async () => ({ error: null }) };
          },
        };
      }
      if (table === "platform_activity_logs") {
        return {
          insert: async (payload: Record<string, unknown>) => {
            auditInserts.push(payload);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    auth: {
      admin: {
        createUser: vi.fn(async () => mockCreateUserResult),
      },
    },
  }),
}));

const { POST } = await import("./route");

const SECRET = "rzp_test_secret_abc";

function sign(orderId: string, paymentId: string) {
  return crypto
    .createHmac("sha256", SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

beforeEach(() => {
  process.env.RAZORPAY_KEY_ID = "rzp_test_key";
  process.env.RAZORPAY_KEY_SECRET = SECRET;
  orderUpdateCalls.length = 0;
  accountUpdateCalls.length = 0;
  auditInserts.length = 0;
  mockProfileRow = { account_id: "acct-123" };
  mockCreateUserResult = {
    data: { user: { id: "user-123" } },
    error: null,
  };
  mockOrderRow = {
    id: "ord-row-1",
    email: "founder@example.com",
    full_name: "Priya Sharma",
    workspace_name: "Acme India",
    plan_code: "watbot_starter_monthly",
    billing_period: "monthly",
    amount_paise: 49900,
    currency: "INR",
    status: "created",
    account_id: null,
    user_id: null,
    period_end: null,
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/billing/razorpay/verify-signup", () => {
  it("rejects an invalid signature with 400", async () => {
    const res = await POST(
      new Request("https://app.test/api/billing/razorpay/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_1",
          razorpay_payment_id: "pay_1",
          razorpay_signature: "0".repeat(64),
          fullName: "Priya Sharma",
          email: "founder@example.com",
          password: "password123",
        }),
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/signature/i);
  });

  it("rejects when payment amount from Razorpay differs from plan price", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "pay_1",
            entity: "payment",
            amount: 100,
            currency: "INR",
            status: "captured",
            order_id: "order_1",
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await POST(
      new Request("https://app.test/api/billing/razorpay/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_AmountBad01",
          razorpay_payment_id: "pay_AmountBad01",
          razorpay_signature: sign("order_AmountBad01", "pay_AmountBad01"),
          fullName: "Priya Sharma",
          email: "founder@example.com",
          password: "password123",
        }),
      }),
    );

    expect(res.status).toBe(400);
    expect(accountUpdateCalls).toHaveLength(0);
  });

  it("creates user, updates workspace Starter ₹499 monthly subscription, and logs audit event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "pay_Valid01",
            entity: "payment",
            amount: 49900,
            currency: "INR",
            status: "captured",
            order_id: "order_Valid01",
            method: "upi",
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await POST(
      new Request("https://app.test/api/billing/razorpay/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_Valid01",
          razorpay_payment_id: "pay_Valid01",
          razorpay_signature: sign("order_Valid01", "pay_Valid01"),
          fullName: "Priya Sharma",
          email: "founder@example.com",
          password: "password123",
          workspaceName: "Acme India",
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, accountId: "acct-123", planKey: "starter" });
    expect(body.subscriptionEndsAt).toBeTruthy();

    expect(accountUpdateCalls[0]).toMatchObject({
      name: "Acme India",
      subscription_plan: "starter",
      subscription_status: "active",
      subscription_amount_inr: 499,
      subscription_currency: "INR",
      razorpay_order_id: "order_Valid01",
      razorpay_payment_id: "pay_Valid01",
    });

    expect(orderUpdateCalls.at(-1)).toMatchObject({
      status: "account_created",
      account_id: "acct-123",
      user_id: "user-123",
    });

    expect(auditInserts[0]).toMatchObject({
      action: "subscription.starter_monthly_paid",
      target_type: "account",
      target_id: "acct-123",
    });
    expect(JSON.stringify(auditInserts[0])).not.toContain("password123");
  });

  it("activates Pro ₹899 monthly subscription when order plan_code is watbot_pro_monthly", async () => {
    mockOrderRow = {
      ...mockOrderRow,
      plan_code: "watbot_pro_monthly",
      amount_paise: 89900,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "pay_Pro01",
            entity: "payment",
            amount: 89900,
            currency: "INR",
            status: "captured",
            order_id: "order_Pro01",
            method: "card",
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await POST(
      new Request("https://app.test/api/billing/razorpay/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_Pro01",
          razorpay_payment_id: "pay_Pro01",
          razorpay_signature: sign("order_Pro01", "pay_Pro01"),
          fullName: "Priya Sharma",
          email: "founder@example.com",
          password: "password123",
          workspaceName: "Acme Pro",
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(accountUpdateCalls[0]).toMatchObject({
      subscription_plan: "pro",
      subscription_amount_inr: 899,
    });
    expect(auditInserts[0]).toMatchObject({
      action: "subscription.pro_monthly_paid",
    });
  });

  it("handles idempotent replay when order was already provisioned", async () => {
    mockOrderRow = {
      ...mockOrderRow,
      status: "account_created",
      account_id: "acct-123",
      user_id: "user-123",
      period_end: "2027-12-13T00:00:00.000Z",
    };

    const res = await POST(
      new Request("https://app.test/api/billing/razorpay/verify-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_order_id: "order_Valid01",
          razorpay_payment_id: "pay_Valid01",
          razorpay_signature: sign("order_Valid01", "pay_Valid01"),
          fullName: "Priya Sharma",
          email: "founder@example.com",
          password: "password123",
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      alreadyCreated: true,
      accountId: "acct-123",
    });
  });
});
