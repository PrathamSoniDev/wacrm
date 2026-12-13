import { Resend } from "resend";

export interface ResendConfigStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasFromEmail: boolean;
  fromEmail: string | null;
}

export function getResendStatus(): ResendConfigStatus {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "";
  return {
    configured: Boolean(apiKey && fromEmail),
    hasApiKey: Boolean(apiKey),
    hasFromEmail: Boolean(fromEmail),
    fromEmail: fromEmail || null,
  };
}

export function isResendConfigured(): boolean {
  return getResendStatus().configured;
}

export interface SendResendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  replyTo?: string;
}

export interface SendResendEmailResult {
  ok: boolean;
  id?: string;
  error?: string;
  statusCode?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(statusCode: number | null | undefined): boolean {
  if (!statusCode) return true;
  return statusCode === 429 || statusCode >= 500;
}

/**
 * Sends a transactional email through the official Resend SDK with
 * bounded retry/backoff on transient rate-limit or server errors.
 */
export async function sendResendEmail(
  params: SendResendEmailParams,
): Promise<SendResendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();

  if (!apiKey || !from) {
    return {
      ok: false,
      error:
        "Resend is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL on the server.",
    };
  }

  const resend = new Resend(apiKey);
  const maxAttempts = 3;
  let lastError = "Failed to send email via Resend";
  let lastStatusCode: number | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await resend.emails.send(
        {
          from,
          to: params.to,
          subject: params.subject,
          html: params.html,
          text: params.text,
          ...(params.replyTo ? { replyTo: params.replyTo } : {}),
        },
        params.idempotencyKey
          ? { idempotencyKey: params.idempotencyKey }
          : undefined,
      );

      if (!response.error && response.data?.id) {
        return { ok: true, id: response.data.id };
      }

      const errObj = response.error as
        | { message?: string; statusCode?: number | null; name?: string }
        | null;
      lastError = errObj?.message || errObj?.name || lastError;
      lastStatusCode = errObj?.statusCode ?? undefined;

      if (!isRetryableStatus(lastStatusCode) || attempt === maxAttempts) {
        return { ok: false, error: lastError, statusCode: lastStatusCode };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === maxAttempts) {
        return { ok: false, error: lastError };
      }
    }

    await sleep(attempt * 600);
  }

  return { ok: false, error: lastError, statusCode: lastStatusCode };
}
