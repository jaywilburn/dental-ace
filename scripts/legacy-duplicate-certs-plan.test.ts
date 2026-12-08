import { describe, expect, it } from "vitest";
import {
  counterMoves,
  decremented,
  hiddenPairs,
  parseSupersedeArgs,
  planSupersede,
  type CertRow,
} from "./legacy-duplicate-certs-plan";

let seq = 0;
function row(over: Partial<CertRow> = {}): CertRow {
  seq += 1;
  return {
    id: `cert-${String(seq).padStart(3, "0")}`,
    attendeeName: "Chelsea Madison",
    attendeeEmail: "chelsea@example.com",
    courseId: "course-a",
    eventId: null,
    legacyCertNumber: `LEGACY-DA151-${String(seq).padStart(5, "0")}`,
    issuedAt: new Date("2026-04-02T00:00:00Z"),
    ...over,
  };
}

describe("planSupersede", () => {
  it("keeps the earliest copy and hides the rest, whatever the gap", () => {
    const late = row({ issuedAt: new Date("2026-04-06T22:30:00Z") });
    const first = row({ issuedAt: new Date("2026-04-02T00:14:00Z") });
    const mid = row({ issuedAt: new Date("2026-04-02T01:50:00Z") });
    const plan = planSupersede([late, first, mid]);
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0].keep.id).toBe(first.id);
    expect(plan.groups[0].hide.map((r) => r.id)).toEqual([mid.id, late.id]);
  });

  it("matches emails after trimming and lowercasing", () => {
    const a = row({ attendeeEmail: "Chelsea@Example.com " });
    const b = row({ attendeeEmail: "chelsea@example.com", issuedAt: new Date("2026-05-01T00:00:00Z") });
    const plan = planSupersede([a, b]);
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0].email).toBe("chelsea@example.com");
    expect(plan.groups[0].keep.id).toBe(a.id);
  });

  it("breaks an issue-date tie on the legacy number", () => {
    const at = new Date("2025-12-31T22:21:00Z");
    const high = row({ legacyCertNumber: "LEGACY-DA148-01474", issuedAt: at });
    const low = row({ legacyCertNumber: "LEGACY-DA148-01473", issuedAt: at });
    expect(planSupersede([high, low]).groups[0].keep.id).toBe(low.id);
  });

  it("treats different courses and different emails as different certificates", () => {
    const plan = planSupersede([
      row({ courseId: "course-a" }),
      row({ courseId: "course-b" }),
      row({ attendeeEmail: "someone-else@example.com", attendeeName: "Someone Else" }),
    ]);
    expect(plan.groups).toEqual([]);
    expect(plan.mixed).toEqual([]);
  });

  it("reports, but never hides, a group that includes a platform-issued certificate", () => {
    const legacy = row();
    const native = row({ legacyCertNumber: null, issuedAt: new Date("2026-11-24T16:14:00Z") });
    const plan = planSupersede([legacy, native]);
    expect(plan.groups).toEqual([]);
    expect(plan.mixed).toHaveLength(1);
    expect(plan.mixed[0].rows.map((r) => r.id)).toEqual([legacy.id, native.id]);
    expect(hiddenPairs(plan)).toEqual([]);
  });

  it("groups event certificates by event", () => {
    const a = row({ courseId: null, eventId: "event-1" });
    const b = row({ courseId: null, eventId: "event-1", issuedAt: new Date("2026-04-03T00:00:00Z") });
    const plan = planSupersede([a, b]);
    expect(plan.groups[0]).toMatchObject({ targetId: "event-1", targetKind: "event", keep: { id: a.id } });
  });

  it("flags the same name under two emails without hiding either", () => {
    const work = row({
      attendeeName: "Christine Boldra",
      attendeeEmail: "healthysmileshyg@outlook.com",
      issuedAt: new Date("2025-10-25T07:42:00Z"),
    });
    const personal = row({
      attendeeName: "christine  boldra ",
      attendeeEmail: "smilemyology@gmail.com",
      issuedAt: new Date("2026-01-11T22:16:00Z"),
    });
    const plan = planSupersede([work, personal]);
    expect(plan.groups).toEqual([]);
    expect(plan.nameOnly).toHaveLength(1);
    expect(plan.nameOnly[0].rows.map((r) => r.id)).toEqual([work.id, personal.id]);
  });

  it("does not flag a name match that is only the hidden copies of one email", () => {
    const plan = planSupersede([row(), row({ issuedAt: new Date("2026-04-07T00:00:00Z") })]);
    expect(plan.nameOnly).toEqual([]);
  });

  it("rejects a row with neither a course nor an event", () => {
    expect(() => planSupersede([row({ courseId: null, eventId: null })])).toThrow(/neither a course nor an event/);
  });
});

describe("counterMoves / hiddenPairs / decremented", () => {
  it("counts hidden rows per course and per event and pairs each with its kept copy", () => {
    const a1 = row({ courseId: "course-a" });
    const a2 = row({ courseId: "course-a", issuedAt: new Date("2026-05-01T00:00:00Z") });
    const a3 = row({ courseId: "course-a", issuedAt: new Date("2026-06-01T00:00:00Z") });
    const e1 = row({ courseId: null, eventId: "event-1", attendeeEmail: "x@example.com" });
    const e2 = row({ courseId: null, eventId: "event-1", attendeeEmail: "x@example.com", issuedAt: new Date("2026-05-01T00:00:00Z") });
    const plan = planSupersede([a1, a2, a3, e1, e2]);
    const moves = counterMoves(plan);
    expect(moves.hiddenTotal).toBe(3);
    expect(Object.fromEntries(moves.perCourse)).toEqual({ "course-a": 2 });
    expect(Object.fromEntries(moves.perEvent)).toEqual({ "event-1": 1 });
    expect(hiddenPairs(plan)).toEqual([
      { id: a2.id, supersededById: a1.id },
      { id: a3.id, supersededById: a1.id },
      { id: e2.id, supersededById: e1.id },
    ]);
  });

  it("floors counters at zero", () => {
    expect(decremented(40, 8)).toBe(32);
    expect(decremented(3, 8)).toBe(0);
  });
});

describe("parseSupersedeArgs", () => {
  it("defaults to a dry run", () => {
    expect(parseSupersedeArgs(["--company=Airway Circle"])).toEqual({ company: "Airway Circle", mode: "dry-run" });
  });

  it("reads --rehearse and --apply", () => {
    expect(parseSupersedeArgs(["--company=x", "--rehearse"]).mode).toBe("rehearse");
    expect(parseSupersedeArgs(["--apply", "--company=x"]).mode).toBe("apply");
  });

  it("requires a company and refuses unknown or conflicting flags", () => {
    expect(() => parseSupersedeArgs(["--apply"])).toThrow(/--company/);
    expect(() => parseSupersedeArgs(["--company=x", "--yes"])).toThrow(/Unrecognised/);
    expect(() => parseSupersedeArgs(["--company=x", "--rehearse", "--apply"])).toThrow(/not both/);
  });
});
