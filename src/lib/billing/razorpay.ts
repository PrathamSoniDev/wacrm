import crypto from "node:crypto";

export const ANNUAL_SUBSCRIPTION = {
  planCode: "watbot_annual",
  planName: "WatBot Annual Plan",
  amountInr: 14999,
  amountPaise: 1499900,
  currency: "INR",
  billingPeriod: "annual",
  durationDays: 365,
  formattedPrice: "₹14,999",
} as const;

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const SAFE_RAZORPAY_ID_RE = /^[a-zA-Z0-9_-]{6,64}$/;

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: "order";
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: "created" | "attempted" | "paid";
  notes: Record<string, string>;
  created_at: number;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: "payment";
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  order_id: string | null;
  method?: string;
  email?: string;
  contact?: string;
  captured?: boolean;
  error_code?: string | null;
  error_description?: string | null;
}

export function getRazorpayConfig(): RazorpayConfig {
  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim() ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ||
    "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  return { keyId, keySecret, webhookSecret };
}

export function isRazorpayConfigured(config: RazorpayConfig = getRazorpayConfig()): boolean {
  return Boolean(config.keyId && config.keySecret);
}

function buildBasicAuthHeader(keyId: string, keySecret: string): string {
  const encoded = Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
  return `Basic ${encoded}`;
}

async function parseRazorpayJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  if (!res.ok) {
    const errObj = parsed.error as { description?: string; code?: string } | undefined;
    const message =
      errObj?.description ||
      (typeof parsed.message === "string" ? parsed.message : null) ||
      `Razorpay API error (${res.status})`;
    throw new Error(message);
  }
  return parsed as unknown as T;
}

export async function createRazorpayOrder(params: {
  receipt: string;
  notes?: Record<string, string>;
  config?: RazorpayConfig;
}): Promise<RazorpayOrderResponse> {
  const config = params.config ?? getRazorpayConfig();
  if (!isRazorpayConfigured(config)) {
    throw new Error("Razorpay API credentials are not configured");
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: "POST",
    headers: {
      Authorization: buildBasicAuthHeader(config.keyId, config.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: ANNUAL_SUBSCRIPTION.amountPaise,
      currency: ANNUAL_SUBSCRIPTION.currency,
      receipt: params.receipt.slice(0, 40),
      payment_capture: 1,
      notes: params.notes ?? {},
    }),
  });

  return parseRazorpayJson<RazorpayOrderResponse>(res);
}

export async function fetchRazorpayPayment(
  paymentId: string,
  config: RazorpayConfig = getRazorpayConfig(),
): Promise<RazorpayPaymentResponse> {
  if (!SAFE_RAZORPAY_ID_RE.test(paymentId)) {
    throw new Error("Invalid Razorpay payment identifier");
  }
  if (!isRazorpayConfigured(config)) {
    throw new Error("Razorpay API credentials are not configured");
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: {
      Authorization: buildBasicAuthHeader(config.keyId, config.keySecret),
    },
  });

  return parseRazorpayJson<RazorpayPaymentResponse>(res);
}

export async function captureRazorpayPayment(
  paymentId: string,
  amountPaise: number = ANNUAL_SUBSCRIPTION.amountPaise,
  config: RazorpayConfig = getRazorpayConfig(),
): Promise<RazorpayPaymentResponse> {
  if (!SAFE_RAZORPAY_ID_RE.test(paymentId)) {
    throw new Error("Invalid Razorpay payment identifier");
  }
  if (!isRazorpayConfigured(config)) {
    throw new Error("Razorpay API credentials are not configured");
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: buildBasicAuthHeader(config.keyId, config.keySecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: ANNUAL_SUBSCRIPTION.currency,
      }),
    },
  );

  return parseRazorpayJson<RazorpayPaymentResponse>(res);
}

function timingSafeHexEquals(expectedDigest: Buffer, providedHex: string): boolean {
  const trimmed = providedHex.trim();
  if (!SHA256_HEX_RE.test(trimmed)) {
    return false;
  }
  const actualBuf = Buffer.from(trimmed, "hex");
  if (actualBuf.length !== expectedDigest.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedDigest, actualBuf);
}

/**
 * Verifies Razorpay Standard Checkout HMAC-SHA256 signature (`order_id|payment_id`).
 */
export function verifyCheckoutSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret?: string;
}): boolean {
  const secret = (params.secret ?? getRazorpayConfig().keySecret).trim();
  if (!secret || !params.orderId || !params.paymentId || !params.signature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest();
  return timingSafeHexEquals(expected, params.signature);
}

/**
 * Verifies Razorpay Webhook `x-razorpay-signature` header against raw request body.
 */
export function verifyWebhookSignature(params: {
  rawBody: string;
  signature: string;
  webhookSecret?: string;
}): boolean {
  const secret = (params.webhookSecret ?? getRazorpayConfig().webhookSecret).trim();
  if (!secret || !params.rawBody || !params.signature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(params.rawBody)
    .digest();
  return timingSafeHexEquals(expected, params.signature);
}

/**
 * Computes the 1-year subscription window (`startsAt`, `endsAt`) as ISO strings.
 */
export function computeAnnualPeriod(fromDate: Date = new Date()): {
  startsAt: string;
  endsAt: string;
} {
  const start = new Date(fromDate.getTime());
  const end = new Date(fromDate.getTime());
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return {
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
  };
}
