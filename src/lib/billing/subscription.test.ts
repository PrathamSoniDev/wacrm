import { describe, expect, it } from "vitest";
import {
  computeTrialPeriod,
  evaluateAccountAccess,
  TRIAL_DURATION_DAYS,
} from "./subscription";

describe("evaluateAccountAccess", () => {
  const baseNow = new Date("2026-12-25T10:00:00.000Z");

  it("allows an active 7-day free trial and reports days remaining", () => {
    const { startsAt, endsAt } = computeTrialPeriod(baseNow);
    const twoDaysLater = new Date(baseNow.getTime() + 2 * 86_400_000);

    const access = evaluateAccountAccess(
      {
        subscription_plan: "trial",
        subscription_status: "trialing",
        subscription_starts_at: startsAt,
        subscription_ends_at: endsAt,
      },
      { now: twoDaysLater },
    );

    expect(access.blocked).toBe(false);
    expect(access.status).toBe("trialing");
    expect(access.isTrial).toBe(true);
    expect(access.daysRemaining).toBe(TRIAL_DURATION_DAYS - 2);
  });

  it("blocks access exactly after 7 days (trial_expired)", () => {
    const { startsAt, endsAt } = computeTrialPeriod(baseNow);
    const afterExpiry = new Date(Date.parse(endsAt) + 1000);

    const access = evaluateAccountAccess(
      {
        subscription_plan: "trial",
        subscription_status: "trialing",
        subscription_starts_at: startsAt,
        subscription_ends_at: endsAt,
      },
      { now: afterExpiry },
    );

    expect(access.blocked).toBe(true);
    expect(access.status).toBe("trial_expired");
    expect(access.daysRemaining).toBe(0);
  });

  it("blocks fallback trial accounts stored with subscription_status=active and plan=trial", () => {
    const { startsAt, endsAt } = computeTrialPeriod(baseNow);
    const afterExpiry = new Date(Date.parse(endsAt) + 60_000);

    const access = evaluateAccountAccess(
      {
        subscription_plan: "trial",
        subscription_status: "active",
        subscription_starts_at: startsAt,
        subscription_ends_at: endsAt,
      },
      { now: afterExpiry },
    );

    expect(access.blocked).toBe(true);
    expect(access.status).toBe("trial_expired");
  });

  it("allows an active annual subscription and blocks an expired one", () => {
    const active = evaluateAccountAccess(
      {
        subscription_plan: "annual",
        subscription_status: "active",
        subscription_ends_at: "2027-12-25T10:00:00.000Z",
      },
      { now: baseNow },
    );
    expect(active.blocked).toBe(false);
    expect(active.status).toBe("active");

    const expired = evaluateAccountAccess(
      {
        subscription_plan: "annual",
        subscription_status: "active",
        subscription_ends_at: "2026-12-20T10:00:00.000Z",
      },
      { now: baseNow },
    );
    expect(expired.blocked).toBe(true);
    expect(expired.status).toBe("subscription_expired");
  });

  it("never blocks Super Admins or BALLX partner-managed workspaces", () => {
    const superAdmin = evaluateAccountAccess(
      {
        subscription_plan: "trial",
        subscription_status: "expired",
        subscription_ends_at: "2026-01-01T00:00:00.000Z",
      },
      { userEmail: "sonipratham217@gmail.com", now: baseNow },
    );
    expect(superAdmin.blocked).toBe(false);
    expect(superAdmin.status).toBe("super_admin");

    const ballx = evaluateAccountAccess(
      {
        partner_source: "ballx",
        subscription_plan: "trial",
        subscription_status: "expired",
        subscription_ends_at: "2026-01-01T00:00:00.000Z",
      },
      { now: baseNow },
    );
    expect(ballx.blocked).toBe(false);
    expect(ballx.status).toBe("partner_managed");
  });

  it("keeps legacy accounts without expiry dates active", () => {
    const legacy = evaluateAccountAccess({ subscription_status: "active" }, { now: baseNow });
    expect(legacy.blocked).toBe(false);
    expect(legacy.status).toBe("active");
  });
});
