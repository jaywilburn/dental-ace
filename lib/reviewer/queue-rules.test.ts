import { describe, expect, it } from "vitest";
import { applicationResult, eventResult, splitByVote, waitLabel } from "./queue-rules";

const now = new Date("2026-12-16T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe("waitLabel", () => {
  it("reads today, 1 day and N days", () => {
    expect(waitLabel(daysAgo(0), now).text).toBe("Waiting today");
    expect(waitLabel(daysAgo(1), now).text).toBe("Waiting 1 day");
    expect(waitLabel(daysAgo(6), now).text).toBe("Waiting 6 days");
  });

  it("marks items waiting 5 days or more as aging", () => {
    expect(waitLabel(daysAgo(4), now).aging).toBe(false);
    expect(waitLabel(daysAgo(5), now).aging).toBe(true);
  });

  it("never goes negative for a future timestamp", () => {
    expect(waitLabel(new Date(now.getTime() + 3_600_000), now).text).toBe("Waiting today");
  });
});

describe("splitByVote", () => {
  it("puts items the viewer approved in their own group and keeps order", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const approvers = new Map([
      ["a", ["me", "x"]],
      ["c", ["x"]],
    ]);
    const { waiting, approved } = splitByVote(items, approvers, "me");
    expect(waiting.map((i) => i.id)).toEqual(["b", "c"]);
    expect(approved.map((i) => i.id)).toEqual(["a"]);
  });
});

describe("search results", () => {
  it("links applications to the review page with status and course ID", () => {
    expect(
      applicationResult({
        id: "a1",
        courseTitle: "Airway",
        status: "APPROVED",
        company: { name: "Summit" },
        accreditedCourse: { courseIdNumber: "ACE-2026-00012" },
      }),
    ).toEqual({
      id: "a1",
      title: "Airway",
      meta: "Summit · ACE-2026-00012",
      href: "/reviewer/a1",
      tag: { label: "Approved", tone: "low" },
    });
  });

  it("links events to the event review page; a pending event has no ID yet", () => {
    const r = eventResult({ id: "e1", name: "", eventIdNumber: null, status: "PENDING", company: { name: "Summit" } });
    expect(r).toMatchObject({ title: "Untitled event", meta: "Summit", href: "/reviewer/events/e1" });
    expect(r.tag).toEqual({ label: "Pending", tone: "high" });
  });
});
