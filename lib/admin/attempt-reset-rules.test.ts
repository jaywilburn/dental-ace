import { describe, it, expect } from "vitest";
import {
  RESET_REASON_MAX,
  lockedOutAttendees,
  parseResetAttemptsForm,
  type AttemptRow,
} from "@/lib/admin/attempt-reset-rules";

const EVENT = "58060397-f6a3-47b7-a048-b1d97c140c41";
const COURSE = "ffae9010-1846-4fc9-b973-031819165c61";

const valid = { scope: "event", targetId: EVENT, attendeeEmail: "  Karla@Example.com ", reason: " Host asked " };

describe("parseResetAttemptsForm", () => {
  it("accepts a valid form, lowercasing the email and trimming the reason", () => {
    expect(parseResetAttemptsForm(valid)).toEqual({
      ok: true,
      data: { scope: "event", targetId: EVENT, attendeeEmail: "karla@example.com", reason: "Host asked" },
    });
  });

  it("names the reason when it is blank", () => {
    expect(parseResetAttemptsForm({ ...valid, reason: "   " })).toEqual({
      ok: false,
      error: "Enter a reason for resetting this attendee's attempts.",
    });
  });

  it("refuses an over-long reason", () => {
    const r = parseResetAttemptsForm({ ...valid, reason: "x".repeat(RESET_REASON_MAX + 1) });
    expect(r.ok).toBe(false);
  });

  it.each([
    ["a bad scope", { scope: "company" }],
    ["a bad id", { targetId: "not-a-uuid" }],
    ["a bad email", { attendeeEmail: "nope" }],
  ])("treats %s as a tampered form", (_label, patch) => {
    expect(parseResetAttemptsForm({ ...valid, ...patch })).toEqual({ ok: false, error: "Invalid reset request." });
  });
});

function row(p: Partial<AttemptRow> & { at: string }): AttemptRow {
  return {
    courseId: p.courseId ?? null,
    eventId: p.eventId === undefined ? EVENT : p.eventId,
    attendeeEmail: p.attendeeEmail ?? "amy@example.com",
    attendeeName: p.attendeeName ?? "Amy Winter",
    passed: p.passed ?? false,
    issuedAt: new Date(p.at),
  };
}

describe("lockedOutAttendees", () => {
  it("lists an identity with three failures and no pass, newest name and time", () => {
    const out = lockedOutAttendees([
      row({ at: "2026-10-02T22:00:10Z" }),
      row({ at: "2026-10-02T22:00:41Z", attendeeName: "amy w" }),
      row({ at: "2026-10-02T22:01:05Z", attendeeEmail: "AMY@example.com" }),
    ]);
    expect(out).toEqual([
      {
        scope: "event",
        targetId: EVENT,
        attendeeEmail: "amy@example.com",
        attendeeName: "Amy Winter",
        failedCount: 3,
        lastAttemptAt: new Date("2026-10-02T22:01:05Z"),
      },
    ]);
  });

  it("leaves out two failures, and anyone who passed", () => {
    expect(
      lockedOutAttendees([row({ at: "2026-10-02T22:00:00Z" }), row({ at: "2026-10-02T22:00:30Z" })]),
    ).toEqual([]);
    expect(
      lockedOutAttendees([
        row({ at: "2026-10-02T22:00:00Z" }),
        row({ at: "2026-10-02T22:01:00Z" }),
        row({ at: "2026-10-02T22:02:00Z", passed: true }),
      ]),
    ).toEqual([]);
  });

  it("keeps the same email on a course and an event apart, newest lockout first", () => {
    const out = lockedOutAttendees([
      row({ at: "2026-07-01T09:59:00Z", eventId: null, courseId: COURSE }),
      row({ at: "2026-07-01T10:00:00Z", eventId: null, courseId: COURSE }),
      row({ at: "2026-07-01T10:01:00Z", eventId: null, courseId: COURSE }),
      row({ at: "2026-10-02T21:59:00Z" }),
      row({ at: "2026-10-02T22:00:00Z" }),
      row({ at: "2026-10-02T22:01:00Z" }),
    ]);
    expect(out.map((o) => [o.scope, o.targetId])).toEqual([
      ["event", EVENT],
      ["course", COURSE],
    ]);
  });
});
