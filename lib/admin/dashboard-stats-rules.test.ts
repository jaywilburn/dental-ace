import { describe, it, expect } from "vitest";
import { barHeights, fillMonths, monthKey, relativeTime } from "@/lib/admin/dashboard-stats-rules";

describe("fillMonths", () => {
  it("returns six months oldest first, zero-filling gaps", () => {
    const now = new Date(Date.UTC(2026, 11, 16));
    const months = fillMonths([{ month: "2026-12", count: 5 }, { month: "2026-09", count: 2 }], now);
    expect(months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(months.map((m) => m.count)).toEqual([0, 0, 2, 0, 0, 5]);
    expect(months.map((m) => m.label)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  it("crosses a year boundary", () => {
    const months = fillMonths([], new Date(Date.UTC(2027, 1, 3)));
    expect(months.map((m) => m.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  it("keys months in UTC", () => {
    expect(monthKey(new Date("2026-12-01T00:30:00Z"))).toBe("2026-12");
  });
});

describe("barHeights", () => {
  it("scales to the tallest bar and keeps small bars visible", () => {
    expect(barHeights([0, 1, 50, 100], 112)).toEqual([0, 4, 56, 112]);
  });
  it("draws nothing when every month is zero", () => {
    expect(barHeights([0, 0], 112)).toEqual([0, 0]);
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-16T18:00:00Z");
  it("steps through minutes, hours and days", () => {
    expect(relativeTime(new Date("2026-12-16T17:59:30Z"), now)).toBe("just now");
    expect(relativeTime(new Date("2026-12-16T17:51:00Z"), now)).toBe("9 min ago");
    expect(relativeTime(new Date("2026-12-16T15:00:00Z"), now)).toBe("3 hr ago");
    expect(relativeTime(new Date("2026-12-15T17:00:00Z"), now)).toBe("1 day ago");
    expect(relativeTime(new Date("2026-12-12T18:00:00Z"), now)).toBe("4 days ago");
  });
  it("falls back to a date after a week", () => {
    expect(relativeTime(new Date("2026-11-01T12:00:00Z"), now)).toBe("Nov 1, 2026");
  });
});
