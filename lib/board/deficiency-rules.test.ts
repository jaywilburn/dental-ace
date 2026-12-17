import { describe, it, expect } from "vitest";
import { deadlineInfo, deficiencyWhere, parseDeficiencyFilter } from "@/lib/board/deficiency-rules";

const now = new Date("2026-12-16T12:00:00Z");
const inDays = (d: number) => new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

describe("parseDeficiencyFilter", () => {
  it("defaults to PENDING and accepts any case", () => {
    expect(parseDeficiencyFilter(undefined)).toBe("PENDING");
    expect(parseDeficiencyFilter("nonsense")).toBe("PENDING");
    expect(parseDeficiencyFilter("overdue")).toBe("OVERDUE");
    expect(parseDeficiencyFilter("ESCALATED")).toBe("ESCALATED");
  });
});

describe("deficiencyWhere", () => {
  it("always scopes to the board", () => {
    for (const f of ["PENDING", "OVERDUE", "DUE_SOON", "ESCALATED", "RESOLVED", "ALL"] as const) {
      expect(deficiencyWhere("b1", f, now).batch).toEqual({ boardId: "b1" });
    }
  });
  it("treats pending past the deadline as overdue", () => {
    expect(deficiencyWhere("b1", "OVERDUE", now).OR).toEqual([
      { status: "ESCALATED" },
      { status: "PENDING", deadlineAt: { lt: now } },
    ]);
  });
  it("limits due soon to pending within 7 days", () => {
    expect(deficiencyWhere("b1", "DUE_SOON", now)).toMatchObject({
      status: "PENDING",
      deadlineAt: { gte: now, lte: inDays(7) },
    });
  });
});

describe("deadlineInfo", () => {
  it("reads resolved, unnotified, overdue, due soon and later", () => {
    expect(deadlineInfo(inDays(-3), "RESOLVED", now)).toEqual({ label: "Resolved", tone: null });
    expect(deadlineInfo(null, "PENDING", now)).toEqual({ label: "No notice sent", tone: "low" });
    expect(deadlineInfo(inDays(-3), "PENDING", now)).toEqual({ label: "Overdue by 3 days", tone: "critical" });
    expect(deadlineInfo(inDays(10), "ESCALATED", now)).toEqual({ label: "Escalated", tone: "critical" });
    expect(deadlineInfo(inDays(-2), "ESCALATED", now)).toEqual({ label: "Overdue by 2 days", tone: "critical" });
    expect(deadlineInfo(new Date(now.getTime() - 3 * 60 * 60 * 1000), "PENDING", now)).toEqual({ label: "Overdue by 1 day", tone: "critical" });
    expect(deadlineInfo(inDays(1), "PENDING", now)).toEqual({ label: "Due in 1 day", tone: "high" });
    expect(deadlineInfo(inDays(7), "PENDING", now)).toEqual({ label: "Due in 7 days", tone: "high" });
    expect(deadlineInfo(inDays(30), "PENDING", now)).toEqual({ label: "Due in 30 days", tone: null });
  });
});
