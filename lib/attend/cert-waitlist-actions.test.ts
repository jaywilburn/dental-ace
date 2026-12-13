import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  joinCertWaitlist: the public "email me when certificates are available" form
  on a zero-balance attendee link. Prisma and next/headers are stubbed; the
  real rate limiter runs (reset between cases).
*/

const prismaMock = vi.hoisted(() => ({
  accreditedCourse: { findUnique: vi.fn() },
  event: { findUnique: vi.fn() },
  certWaitlistEntry: { upsert: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: () => "10.0.0.1" })) }));

import { joinCertWaitlist } from "@/lib/attend/cert-waitlist-actions";
import { __resetRateLimit } from "@/lib/rate-limit";

const TOKEN = "3f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000);
const PAST = new Date(Date.now() - 24 * 3600 * 1000);
const COURSE_FORM = { token: TOKEN, kind: "course", attendeeName: "Jane Doe", attendeeEmail: "Jane@Example.com" };

function course(over: Record<string, unknown> = {}) {
  return { id: "course-1", companyId: "c1", expiresAt: FUTURE, retiredAt: null, company: { certBalance: 0 }, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetRateLimit();
});

describe("joinCertWaitlist", () => {
  it("adds the student to the course waitlist with a lowercased email", async () => {
    prismaMock.accreditedCourse.findUnique.mockResolvedValue(course());
    await expect(joinCertWaitlist(COURSE_FORM)).resolves.toEqual({ status: "joined" });
    expect(prismaMock.certWaitlistEntry.upsert).toHaveBeenCalledWith({
      where: { courseId_attendeeEmail: { courseId: "course-1", attendeeEmail: "jane@example.com" } },
      create: { companyId: "c1", courseId: "course-1", attendeeName: "Jane Doe", attendeeEmail: "jane@example.com" },
      update: { attendeeName: "Jane Doe", notifiedAt: null, lastError: null },
    });
  });

  it("adds the student to an event waitlist", async () => {
    prismaMock.event.findUnique.mockResolvedValue({
      id: "event-1",
      companyId: "c1",
      status: "APPROVED",
      expiresAt: FUTURE,
      company: { certBalance: 0 },
    });
    await expect(joinCertWaitlist({ ...COURSE_FORM, kind: "event" })).resolves.toEqual({ status: "joined" });
    expect(prismaMock.certWaitlistEntry.upsert.mock.calls[0][0].where).toEqual({
      eventId_attendeeEmail: { eventId: "event-1", attendeeEmail: "jane@example.com" },
    });
  });

  it("says certificates are available when the balance came back meanwhile", async () => {
    prismaMock.accreditedCourse.findUnique.mockResolvedValue(course({ company: { certBalance: 5 } }));
    await expect(joinCertWaitlist(COURSE_FORM)).resolves.toEqual({ status: "available" });
    expect(prismaMock.certWaitlistEntry.upsert).not.toHaveBeenCalled();
  });

  it("refuses a closed or unknown link", async () => {
    prismaMock.accreditedCourse.findUnique.mockResolvedValueOnce(course({ expiresAt: PAST }));
    await expect(joinCertWaitlist(COURSE_FORM)).resolves.toEqual({ status: "closed" });
    prismaMock.accreditedCourse.findUnique.mockResolvedValueOnce(null);
    await expect(joinCertWaitlist(COURSE_FORM)).resolves.toEqual({ status: "closed" });
    expect(prismaMock.certWaitlistEntry.upsert).not.toHaveBeenCalled();
  });

  it("returns field errors without touching the DB", async () => {
    const r = await joinCertWaitlist({ ...COURSE_FORM, attendeeEmail: "jane@gmail.con" });
    expect(r.status).toBe("invalid");
    expect(prismaMock.accreditedCourse.findUnique).not.toHaveBeenCalled();
  });

  it("rate-limits repeated sign-ups from one address", async () => {
    prismaMock.accreditedCourse.findUnique.mockResolvedValue(course());
    for (let i = 0; i < 5; i++) await joinCertWaitlist(COURSE_FORM);
    await expect(joinCertWaitlist(COURSE_FORM)).resolves.toEqual({ status: "rate_limited" });
  });
});
