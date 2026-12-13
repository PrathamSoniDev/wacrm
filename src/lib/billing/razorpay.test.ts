import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANNUAL_SUBSCRIPTION,
  computeAnnualPeriod,
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "./razorpay";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ANNUAL_SUBSCRIPTION", () => {
  it("enforces fixed ₹14,999 INR annual pricing", () => {
    expect(ANNUAL_SUBSCRIPTION.amountInr).toBe(14999);
    expect(ANNUAL_SUBSCRIPTION.amountPaise).toBe(1499900);
    expect(ANNUAL_SUBSCRIPTION.currency).toBe("INR");
    expect(ANNUAL_SUBSCRIPTION.billingPeriod).toBe("annual");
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
  it("creates an order with Basic Auth and fixed ₹14,999 amount", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "order_Test123",
          entity: "order",
          amount: 1499900,
          amount_paid: 0,
          amount_due: 1499900,
          currency: "INR",
          receipt: "watbot_123",
          status: "created",
          notes: {},
          created_at: 1700000000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const order = await createRazorpayOrder({
      receipt: "watbot_123",
      notes: { email: "founder@example.com" },
      config: { keyId: "rzp_test_key", keySecret: "sec", webhookSecret: "" },
    });

    expect(order.id).toBe("order_Test123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("rzp_test_key:sec").toString("base64")}`,
    );
    const body = JSON.parse(init.body as string);
    expect(body.amount).toBe(1499900);
    expect(body.currency).toBe("INR");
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

  it("computes a full 1-year UTC annual period", () => {
    const { startsAt, endsAt } = computeAnnualPeriod(
      new Date("2026-06-15T10:00:00.000Z"),
    );
    expect(startsAt).toBe("2026-06-15T10:00:00.000Z");
    expect(endsAt).toBe("2027-06-15T10:00:00.000Z");
  });
});
