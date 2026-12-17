import { describe, it, expect } from "vitest";
import { auditResult, auditSearchWhere, licenseeResult, licenseeSearchWhere } from "@/lib/board/search-rules";

describe("licenseeSearchWhere", () => {
  it("always pins the board's state", () => {
    expect(licenseeSearchWhere("smith", "TX").state).toBe("TX");
    expect(licenseeSearchWhere("jane smith", "CA").state).toBe("CA");
  });
  it("adds a first + last name match for two words", () => {
    expect(licenseeSearchWhere("jane", "TX").OR).toHaveLength(4);
    expect(licenseeSearchWhere("jane smith", "TX").OR).toHaveLength(5);
  });
});

describe("auditSearchWhere", () => {
  it("always pins the board", () => {
    expect(auditSearchWhere("q1", "board-1").boardId).toBe("board-1");
  });
});

describe("licenseeResult", () => {
  const row = {
    id: "l1",
    licenseNumber: "TX-RDH-91043",
    licenseType: "RDH" as const,
    user: { firstName: "Sarah", lastName: "Mitchell", email: "sarah@example.com" },
    openDeficiencies: 0,
  };
  it("links by license number and shows type, number and email", () => {
    expect(licenseeResult(row, () => "RDH")).toEqual({
      id: "l1",
      title: "Sarah Mitchell",
      meta: "RDH · TX-RDH-91043 · sarah@example.com",
      href: "/board/licensees/TX-RDH-91043",
      tag: undefined,
    });
  });
  it("flags open deficiencies", () => {
    expect(licenseeResult({ ...row, openDeficiencies: 2 }, () => "RDH").tag).toEqual({
      label: "2 open deficiencies",
      tone: "critical",
    });
  });
});

describe("auditResult", () => {
  it("summarizes the batch and tags active audits", () => {
    const r = auditResult({
      id: "b1",
      batchCode: "TX-2026-001",
      name: "Q4 hygienists",
      status: "ACTIVE",
      selectedCount: 20,
      deficientCount: 3,
      createdAt: new Date("2026-11-02T12:00:00Z"),
    });
    expect(r).toMatchObject({
      title: "Q4 hygienists",
      meta: "TX-2026-001 · 20 selected · 3 deficient · Nov 2, 2026",
      href: "/board/audits/b1",
      tag: { label: "Active" },
    });
  });
});
