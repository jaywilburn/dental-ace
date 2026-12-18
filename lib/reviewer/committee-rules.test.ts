import { describe, it, expect } from "vitest";
import { REQUIRED_APPROVALS, canVote, reachesApproval, tallyState } from "@/lib/reviewer/committee-rules";

describe("canVote", () => {
  it("lets only committee reviewers vote", () => {
    expect(canVote({ staffRole: "REVIEWER" })).toBe(true);
    expect(canVote({ staffRole: "ADMIN" })).toBe(false);
    expect(canVote({ staffRole: "NONE" })).toBe(false);
    expect(canVote(null)).toBe(false);
  });
});

describe("tallyState", () => {
  it("requires three approvals", () => {
    expect(REQUIRED_APPROVALS).toBe(3);
  });

  it("counts distinct reviewers and spots the viewer's vote", () => {
    const t = tallyState([{ reviewerId: "a" }, { reviewerId: "b" }], "a");
    expect(t).toEqual({ count: 2, required: 3, remaining: 1, hasVoted: true, willFinalize: false });
  });

  it("flags the vote that would accredit", () => {
    expect(tallyState([{ reviewerId: "a" }, { reviewerId: "b" }], "c").willFinalize).toBe(true);
    expect(tallyState([{ reviewerId: "a" }], "c").willFinalize).toBe(false);
    expect(tallyState([], "c")).toMatchObject({ count: 0, remaining: 3, hasVoted: false });
  });
});

describe("reachesApproval", () => {
  it("accredits on the third approval, not before", () => {
    expect(reachesApproval(1)).toBe(false);
    expect(reachesApproval(2)).toBe(false);
    expect(reachesApproval(3)).toBe(true);
  });
});
