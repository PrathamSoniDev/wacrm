import { describe, expect, it } from "vitest";
import {
  getPreviousCalendarMonthRange,
  isLocalMonthlySendWindow,
  resolveReportTimeZone,
} from "./monthly-metrics";

describe("monthly report period calculations", () => {
  it("defaults invalid timezones to Asia/Kolkata", () => {
    expect(resolveReportTimeZone(undefined)).toBe("Asia/Kolkata");
    expect(resolveReportTimeZone("Invalid/Zone")).toBe("Asia/Kolkata");
    expect(resolveReportTimeZone("America/New_York")).toBe("America/New_York");
  });

  it("computes previous calendar month boundaries accurately in Asia/Kolkata (+05:30)", () => {
    // 2026-12-01 09:00:00 IST = 2026-12-01 03:30:00 UTC
    const now = new Date("2026-12-01T03:30:00Z");
    const period = getPreviousCalendarMonthRange(now, "Asia/Kolkata");

    expect(period.reportMonth).toBe("2026-11");
    expect(period.monthLabel).toBe("November 2026");
    // Nov 1 00:00 IST = Oct 31 18:30 UTC
    expect(period.periodStart.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    // Dec 1 00:00 IST = Nov 30 18:30 UTC
    expect(period.periodEnd.toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });

  it("handles January -> December year rollover", () => {
    const now = new Date("2027-01-01T04:00:00Z");
    const period = getPreviousCalendarMonthRange(now, "Asia/Kolkata");
    expect(period.reportMonth).toBe("2026-12");
    expect(period.monthLabel).toBe("December 2026");
  });

  it("detects 9:00 AM on the 1st in the recipient timezone", () => {
    // 2026-12-01 03:30 UTC == 09:00 IST on Dec 1
    expect(
      isLocalMonthlySendWindow(new Date("2026-12-01T03:30:00Z"), "Asia/Kolkata"),
    ).toBe(true);

    // 2026-12-01 03:00 UTC == 08:30 IST on Dec 1 (too early)
    expect(
      isLocalMonthlySendWindow(new Date("2026-12-01T03:00:00Z"), "Asia/Kolkata"),
    ).toBe(false);

    // 2026-12-02 04:00 UTC == Dec 2 IST (not day 1)
    expect(
      isLocalMonthlySendWindow(new Date("2026-12-02T04:00:00Z"), "Asia/Kolkata"),
    ).toBe(false);
  });
});
