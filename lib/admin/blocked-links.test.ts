import { describe, it, expect } from "vitest";
import { rankBlockedLinkCompanies, type BlockedLinkRow } from "@/lib/admin/blocked-links";

function row(over: Partial<BlockedLinkRow>): BlockedLinkRow {
  return {
    id: "c",
    name: "Co",
    liveCourses: 1,
    liveEvents: 0,
    waiting: 0,
    blockedDays: 0,
    lastBlockedAt: null,
    accountHolders: 0,
    ...over,
  };
}

describe("rankBlockedLinkCompanies", () => {
  it("drops companies with no live course or event link", () => {
    const out = rankBlockedLinkCompanies([row({ id: "a", liveCourses: 0, liveEvents: 0 }), row({ id: "b" })]);
    expect(out.map((r) => r.id)).toEqual(["b"]);
  });

  it("puts waiting students first, then recent blocked days, then more live links, then name", () => {
    const out = rankBlockedLinkCompanies([
      row({ id: "links", name: "Zeta", liveCourses: 9 }),
      row({ id: "blocked", name: "Beta", blockedDays: 3 }),
      row({ id: "waiting", name: "Gamma", waiting: 2 }),
      row({ id: "alpha", name: "Alpha" }),
    ]);
    expect(out.map((r) => r.id)).toEqual(["waiting", "blocked", "links", "alpha"]);
  });

  it("counts events as live links", () => {
    const [r] = rankBlockedLinkCompanies([row({ liveCourses: 0, liveEvents: 2 })]);
    expect(r.liveLinks).toBe(2);
  });
});
