import { describe, it, expect } from "vitest";
import { attentionItems, type AttentionInput } from "@/lib/admin/attention-rules";

function input(over: Partial<AttentionInput> = {}): AttentionInput {
  return {
    blockedLinks: [],
    missingQuiz: [],
    lockedAttendees: 0,
    accessRequests: 0,
    pendingReview: 0,
    drafts: [],
    newLeads: 0,
    ...over,
  };
}

describe("attentionItems", () => {
  it("is empty when nothing needs attention", () => {
    expect(attentionItems(input())).toEqual([]);
  });

  it("orders students-blocked first, then breakage, then queues", () => {
    const items = attentionItems(
      input({
        newLeads: 2,
        pendingReview: 3,
        accessRequests: 1,
        lockedAttendees: 2,
        drafts: [{ id: "d1", companyId: "c1", companyName: "Co", label: "Course A" }],
        missingQuiz: [{ id: "c2", name: "Quizless", count: 2, certBalance: 5 }],
        blockedLinks: [{ id: "c3", name: "Blocked", liveLinks: 3, waiting: 4 }],
      }),
    );
    expect(items.map((i) => i.key)).toEqual([
      "blocked-links",
      "missing-quiz",
      "locked-attendees",
      "access-requests",
      "pending-review",
      "course-drafts",
      "new-leads",
    ]);
    expect(items.map((i) => i.severity)).toEqual(["critical", "high", "high", "medium", "medium", "low", "low"]);
  });

  it("sums blocked links and waiting students across providers", () => {
    const [item] = attentionItems(
      input({
        blockedLinks: [
          { id: "a", name: "A", liveLinks: 2, waiting: 3 },
          { id: "b", name: "B", liveLinks: 1, waiting: 0 },
        ],
      }),
    );
    expect(item.title).toBe("3 attendee links are turning students away");
    expect(item.detail).toBe("2 providers have no certificates left · 3 students waiting");
    expect(item.chips?.map((c) => c.meta)).toEqual(["3 waiting", "1 link"]);
    expect(item.chips?.[0].href).toBe("/admin/companies/a?tab=billing");
  });

  it("uses singular copy for one of anything", () => {
    const items = attentionItems(input({ lockedAttendees: 1, accessRequests: 1, pendingReview: 1, newLeads: 1 }));
    expect(items.map((i) => i.title)).toEqual([
      "1 attendee is locked out of a quiz",
      "1 access request is waiting",
      "1 application is pending review",
      "1 new lead this week",
    ]);
  });

  it("says missing quizzes are hurting attendees now only when a provider has certificates", () => {
    const urgent = attentionItems(input({ missingQuiz: [{ id: "a", name: "A", count: 1, certBalance: 10 }] }))[0];
    const later = attentionItems(input({ missingQuiz: [{ id: "a", name: "A", count: 1, certBalance: 0 }] }))[0];
    expect(urgent.title).toBe("1 active course is missing a certificate quiz");
    expect(urgent.detail).toMatch(/hitting this now/);
    expect(later.detail).toMatch(/cannot earn/);
  });

  it("links the drafts action to the latest draft and lists chips only for several", () => {
    const one = attentionItems(input({ drafts: [{ id: "d1", companyId: "c1", companyName: "Co", label: "A" }] }))[0];
    expect(one.href).toBe("/admin/companies/c1/courses/new?draft=d1");
    expect(one.actionLabel).toBe("Resume draft");
    expect(one.chips).toBeUndefined();

    const many = attentionItems(
      input({
        drafts: [
          { id: "d2", companyId: "c2", companyName: "Co2", label: "B" },
          { id: "d1", companyId: "c1", companyName: "Co", label: "A" },
        ],
      }),
    )[0];
    expect(many.href).toBe("/admin/companies/c2/courses/new?draft=d2");
    expect(many.actionLabel).toBe("Resume latest");
    expect(many.chips).toHaveLength(2);
  });

  it("contains no em dashes in any copy", () => {
    const items = attentionItems(
      input({
        blockedLinks: [{ id: "a", name: "A", liveLinks: 1, waiting: 1 }],
        missingQuiz: [{ id: "b", name: "B", count: 1, certBalance: 1 }],
        lockedAttendees: 1,
        accessRequests: 1,
        pendingReview: 1,
        drafts: [{ id: "d", companyId: "c", companyName: "C", label: "L" }],
        newLeads: 1,
      }),
    );
    for (const i of items) expect(`${i.title} ${i.detail ?? ""} ${i.actionLabel}`).not.toContain("—");
  });
});
