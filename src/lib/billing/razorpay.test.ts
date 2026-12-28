import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SUBSCRIPTION_PLAN,
  SUBSCRIPTION_PLANS,
  computeAnnualPeriod,
  computeMonthlyPeriod,
  createRazorpayOrder,
  fetchRazorpayPayment,
  findSubscriptionPlan,
  resolveSubscriptionPlan,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "./razorpay";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SUBSCRIPTION_PLANS", () => {
  it("defines Starter (₹499/mo) and Pro (₹899/mo) monthly INR plans", () => {
    expect(SUBSCRIPTION_PLANS.starter.amountInr).toBe(499);
    expect(SUBSCRIPTION_PLANS.starter.amountPaise).toBe(49900);
    expect(SUBSCRIPTION_PLANS.starter.currency).toBe("INR");
    expect(SUBSCRIPTION_PLANS.starter.billingPeriod).toBe("monthly");

    expect(SUBSCRIPTION_PLANS.pro.amountInr).toBe(899);
    expect(SUBSCRIPTION_PLANS.pro.amountPaise).toBe(89900);
    expect(SUBSCRIPTION_PLANS.pro.currency).toBe("INR");
    expect(SUBSCRIPTION_PLANS.pro.billingPeriod).toBe("monthly");

    expect(DEFAULT_SUBSCRIPTION_PLAN.planKey).toBe("starter");
  });

  it("matches plan keys and codes case-insensitively", () => {
    expect(findSubscriptionPlan("starter")?.amountInr).toBe(499);
    expect(findSubscriptionPlan("watbot_starter_monthly")?.planKey).toBe("starter");
    expect(findSubscriptionPlan("PRO")?.amountInr).toBe(899);
    expect(findSubscriptionPlan("watbot_pro_monthly")?.planKey).toBe("pro");
    expect(findSubscriptionPlan("enterprise")).toBeNull();
    expect(resolveSubscriptionPlan("unknown").planKey).toBe("starter");
  });
});

describe("verifyCheckoutSignature", () => {
  const secret = "rzp_test_secret_123";

  it("accepts a valid HMAC-SHA256 signature", () => {
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";
    const signature = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyCheckoutSignature({ orderId, paymentId, signature, secret }),
    ).toBe(true);
  });

  it("rejects tampered payment id, non-hex signatures, and empty values", () => {
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";
    const signature = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyCheckoutSignature({
        orderId,
        paymentId: "pay_TAMPERED",
        signature,
        secret,
      }),
    ).toBe(false);
    expect(
      verifyCheckoutSignature({
        orderId,
        paymentId,
        signature: "not-hex",
        secret,
      }),
    ).toBe(false);
    expect(
      verifyCheckoutSignature({ orderId, paymentId, signature, secret: "" }),
    ).toBe(false);
  });
});

describe("verifyWebhookSignature", () => {
  const webhookSecret = "whsec_test_999";

  it("validates raw JSON webhook payload signatures", () => {
    const rawBody = JSON.stringify({ event: "payment.captured" });
    const signature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    expect(
      verifyWebhookSignature({ rawBody, signature, webhookSecret }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({
        rawBody: rawBody + " ",
        signature,
        webhookSecret,
      }),
    ).toBe(false);
  });
});

describe("Razorpay REST client", () => {
  it("creates an order with Basic Auth for Starter (₹499) and Pro (₹899)", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          id: `order_${parsed.amount}`,
          entity: "order",
          amount: parsed.amount,
          amount_paid: 0,
          amount_due: parsed.amount,
          currency: "INR",
          receipt: "watbot_123",
          status: "created",
          notes: {},
          created_at: 1700000000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const starterOrder = await createRazorpayOrder({
      receipt: "watbot_starter",
      amountPaise: SUBSCRIPTION_PLANS.starter.amountPaise,
      notes: { email: "founder@example.com" },
      config: { keyId: "rzp_test_key", keySecret: "sec", webhookSecret: "" },
    });
    expect(starterOrder.amount).toBe(49900);

    const proOrder = await createRazorpayOrder({
      receipt: "watbot_pro",
      amountPaise: SUBSCRIPTION_PLANS.pro.amountPaise,
      notes: { email: "founder@example.com" },
      config: { keyId: "rzp_test_key", keySecret: "sec", webhookSecret: "" },
    });
    expect(proOrder.amount).toBe(89900);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("rzp_test_key:sec").toString("base64")}`,
    );
  });

  it("rejects malformed payment IDs before calling fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchRazorpayPayment("../orders", {
        keyId: "k",
        keySecret: "s",
        webhookSecret: "",
      }),
    ).rejects.toThrow(/Invalid Razorpay payment identifier/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("computes UTC monthly and annual windows", () => {
    const monthly = computeMonthlyPeriod(
      new Date("2026-06-15T10:00:00.000Z"),
    );
    expect(monthly.startsAt).toBe("2026-06-15T10:00:00.000Z");
    expect(monthly.endsAt).toBe("2026-07-15T10:00:00.000Z");

    const annual = computeAnnualPeriod(new Date("2026-06-15T10:00:00.000Z"));
    expect(annual.startsAt).toBe("2026-06-15T10:00:00.000Z");
    expect(annual.endsAt).toBe("2027-06-15T10:00:00.000Z");
  });
});
