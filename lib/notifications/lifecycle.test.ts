import { describe, it, expect } from "vitest";
import {
  daysUntil,
  dueCourseReminders,
  balanceAlertKind,
  balanceCrossing,
  isCooldownElapsed,
} from "@/lib/notifications/lifecycle";

const now = new Date("2026-06-03T00:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);

describe("daysUntil", () => {
  it("counts whole days ahead (ceil)", () => {
    expect(daysUntil(inDays(30), now)).toBe(30);
    expect(daysUntil(new Date(now.getTime() + 1000), now)).toBe(1);
    expect(daysUntil(now, now)).toBe(0);
  });
});

describe("dueCourseReminders", () => {
  it("returns nothing beyond 60 days", () => {
    expect(dueCourseReminders(61)).toEqual([]);
  });
  it("returns d60 between 31 and 60 inclusive", () => {
    expect(dueCourseReminders(60)).toEqual(["d60"]);
    expect(dueCourseReminders(31)).toEqual(["d60"]);
  });
  it("returns both d60 and d30 at 30 or fewer days", () => {
    expect(dueCourseReminders(30)).toEqual(["d60", "d30"]);
    expect(dueCourseReminders(1)).toEqual(["d60", "d30"]);
  });
});

describe("balanceAlertKind", () => {
  it("returns exhausted at zero", () => {
    expect(balanceAlertKind(0, 25)).toBe("exhausted");
  });
  it("returns low at or below threshold but above zero", () => {
    expect(balanceAlertKind(25, 25)).toBe("low");
    expect(balanceAlertKind(1, 25)).toBe("low");
  });
  it("returns null above threshold", () => {
    expect(balanceAlertKind(26, 25)).toBe(null);
  });
});

describe("isCooldownElapsed", () => {
  it("is true when never sent", () => {
    expect(isCooldownElapsed(null, now, 7)).toBe(true);
  });
  it("is false within the window", () => {
    expect(isCooldownElapsed(inDays(-6), now, 7)).toBe(false);
  });
  it("is true at or beyond the window", () => {
    expect(isCooldownElapsed(inDays(-7), now, 7)).toBe(true);
  });
});

describe("balanceCrossing", () => {
  it("is low when an issue lands the balance exactly on the threshold", () => {
    expect(balanceCrossing(25, 25)).toBe("low");
  });
  it("is exhausted when an issue takes the last certificate", () => {
    expect(balanceCrossing(0, 25)).toBe("exhausted");
  });
  it("is nothing above the threshold", () => {
    expect(balanceCrossing(26, 25)).toBe(null);
  });
  it("is nothing while the balance is already below the threshold", () => {
    expect(balanceCrossing(24, 25)).toBe(null);
    expect(balanceCrossing(1, 25)).toBe(null);
  });
  it("is exhausted, never low, when the threshold is zero", () => {
    expect(balanceCrossing(0, 0)).toBe("exhausted");
  });
});
