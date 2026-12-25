import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  computeTrialPeriod,
  TRIAL_DURATION_DAYS,
} from "@/lib/billing/subscription";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TRIAL_SIGNUP_RATE_LIMIT = {
  limit: 8,
  windowMs: 10 * 60_000,
};

export async function POST(request: Request) {
  try {
    let body: {
      fullName?: unknown;
      email?: unknown;
      password?: unknown;
      workspaceName?: unknown;
    };

    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const workspaceName =
      typeof body.workspaceName === "string"
        ? body.workspaceName.trim().slice(0, 120)
        : "";

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 },
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 },
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 },
      );
    }

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() ||
      "unknown";
    const rl = checkRateLimit(
      `trial-signup:${ip}:${email}`,
      TRIAL_SIGNUP_RATE_LIMIT,
    );
    if (!rl.success) {
      return rateLimitResponse(rl);
    }

    const admin = supabaseAdmin();
    const { data: existingProfile, error: profileLookupErr } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();

    if (profileLookupErr) {
      console.error("[trial-signup] profile lookup error:", profileLookupErr);
      return NextResponse.json(
        { error: "Unable to verify account availability." },
        { status: 500 },
      );
    }

    if (existingProfile) {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 },
      );
    }

    const { data: createdAuth, error: authErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

    if (authErr || !createdAuth.user) {
      const msg = authErr?.message || "Failed to create user account.";
      const isConflict = /already/i.test(msg);
      console.error("[trial-signup] createUser failed:", msg);
      return NextResponse.json(
        { error: msg },
        { status: isConflict ? 409 : 500 },
      );
    }

    const userId = createdAuth.user.id;
    const resolvedWorkspaceName = workspaceName || fullName;

    const { data: profileRow } = await admin
      .from("profiles")
      .select("account_id")
      .eq("user_id", userId)
      .maybeSingle();

    let accountId = (profileRow?.account_id as string | null) ?? null;

    if (!accountId) {
      const { data: fallbackAccount, error: acctCreateErr } = await admin
        .from("accounts")
        .insert({
          name: resolvedWorkspaceName,
          owner_user_id: userId,
        })
        .select("id")
        .single();

      if (acctCreateErr || !fallbackAccount) {
        console.error("[trial-signup] fallback account error:", acctCreateErr);
        return NextResponse.json(
          { error: "Failed to provision workspace account." },
          { status: 500 },
        );
      }

      accountId = fallbackAccount.id as string;

      await admin.from("profiles").upsert(
        {
          user_id: userId,
          full_name: fullName,
          email,
          account_id: accountId,
          account_role: "owner",
        },
        { onConflict: "user_id" },
      );
    }

    const { startsAt, endsAt } = computeTrialPeriod(
      new Date(),
      TRIAL_DURATION_DAYS,
    );

    const primaryPayload = {
      name: resolvedWorkspaceName,
      status: "active",
      subscription_plan: "trial",
      subscription_status: "trialing",
      subscription_amount_inr: 0,
      subscription_currency: "INR",
      subscription_starts_at: startsAt,
      subscription_ends_at: endsAt,
      trial_started_at: startsAt,
      trial_ends_at: endsAt,
    };

    let { error: acctUpdateErr } = await admin
      .from("accounts")
      .update(primaryPayload)
      .eq("id", accountId);

    // Graceful fallback if migration 066_seven_day_free_trial.sql hasn't been
    // applied yet on the target Supabase instance (missing columns or check
    // constraint rejecting 'trialing'). subscription_plan='trial' +
    // subscription_ends_at still drives exact 7-day expiry blocking.
    if (acctUpdateErr) {
      console.warn(
        "[trial-signup] primary trial update failed, applying compatibility fallback:",
        acctUpdateErr.message,
      );
      const fallbackRes = await admin
        .from("accounts")
        .update({
          name: resolvedWorkspaceName,
          status: "active",
          subscription_plan: "trial",
          subscription_status: "active",
          subscription_amount_inr: 0,
          subscription_currency: "INR",
          subscription_starts_at: startsAt,
          subscription_ends_at: endsAt,
        })
        .eq("id", accountId);
      acctUpdateErr = fallbackRes.error;
    }

    if (acctUpdateErr) {
      console.error("[trial-signup] account update error:", acctUpdateErr);
      return NextResponse.json(
        { error: "Account created, but failed to initialize free trial." },
        { status: 500 },
      );
    }

    try {
      await admin.from("platform_activity_logs").insert({
        admin_user_id: userId,
        admin_email: email,
        action: "subscription.trial_started",
        target_type: "account",
        target_id: accountId,
        metadata: {
          plan_code: "watbot_trial_7d",
          trial_days: TRIAL_DURATION_DAYS,
          trial_starts_at: startsAt,
          trial_ends_at: endsAt,
        },
      });
    } catch (logErr) {
      console.error("[trial-signup] audit log warning:", logErr);
    }

    return NextResponse.json({
      ok: true,
      accountId,
      trialStartsAt: startsAt,
      trialEndsAt: endsAt,
      trialDays: TRIAL_DURATION_DAYS,
    });
  } catch (err) {
    console.error("[POST /api/billing/trial-signup] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to start 7-day free trial.",
      },
      { status: 500 },
    );
  }
}
