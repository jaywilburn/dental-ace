import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  resetAttendeeAttempts: admin-only, company row lock, refuses an attendee who
  passed or has nothing to reset, stamps (never deletes) only failed un-reset
  rows, and writes one ATTENDEE_ATTEMPTS_RESET audit row in the same transaction.
*/

const { requireStaff, recordAdminAction, txMock, prismaMock, redirectMock } = vi.hoisted(() => {
  const txMock = {
    $executeRaw: vi.fn(),
    issuedCertificate: { findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  };
  return {
    requireStaff: vi.fn(),
    recordAdminAction: vi.fn(),
    txMock,
    prismaMock: {
      $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
      event: { findUnique: vi.fn() },
      accreditedCourse: { findUnique: vi.fn() },
    },
    redirectMock: vi.fn((url: string): never => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
  };
});

vi.mock("@/lib/auth/session", () => ({ requireStaff }));
vi.mock("@/lib/admin/audit", () => ({ recordAdminAction }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { resetAttendeeAttempts } from "@/lib/admin/attempt-reset";

const EVENT = "58060397-f6a3-47b7-a048-b1d97c140c41";
const COURSE = "ffae9010-1846-4fc9-b973-031819165c61";
const COMPANY = "e897a5b6-2df8-4ec4-ace3-7ecbcc111a5b";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const eventForm = { scope: "event", targetId: EVENT, attendeeEmail: "Amy@Example.com", reason: "Host asked" };

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({ id: "admin-1" });
  prismaMock.event.findUnique.mockResolvedValue({
    companyId: COMPANY,
    name: "Dental Leadership Collective Retreat",
    eventIdNumber: "ACE-EVT-2026-00025",
    company: { name: "UpLevel Partners LLC" },
  });
  prismaMock.accreditedCourse.findUnique.mockResolvedValue({
    companyId: COMPANY,
    courseIdNumber: "ACE-2026-00037",
    application: { courseTitle: "BUILDING A FIVE-STAR PRACTICE" },
    company: { name: "UpLevel Partners LLC" },
  });
  txMock.issuedCertificate.findFirst.mockResolvedValue(null);
  txMock.issuedCertificate.updateMany.mockResolvedValue({ count: 2 });
});

describe("resetAttendeeAttempts", () => {
  it("refuses a non-admin before touching the DB", async () => {
    requireStaff.mockRejectedValue(new Error("NEXT_REDIRECT:/home"));
    await expect(resetAttendeeAttempts(form(eventForm))).rejects.toThrow("NEXT_REDIRECT:/home");
    expect(requireStaff).toHaveBeenCalledWith("ADMIN");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("locks the company, stamps failed un-reset rows and audits, all in one transaction", async () => {
    await expect(resetAttendeeAttempts(form(eventForm))).rejects.toThrow("NEXT_REDIRECT:/admin/attempts?ok=reset");

    expect(txMock.$executeRaw).toHaveBeenCalledTimes(1);
    const emailWhere = { equals: "amy@example.com", mode: "insensitive" };
    expect(txMock.issuedCertificate.updateMany).toHaveBeenCalledWith({
      where: { eventId: EVENT, attendeeEmail: emailWhere, passed: false, attemptResetAt: null },
      data: { attemptResetAt: expect.any(Date) },
    });
    expect(txMock.issuedCertificate.deleteMany).not.toHaveBeenCalled();
    expect(recordAdminAction).toHaveBeenCalledTimes(1);
    expect(recordAdminAction).toHaveBeenCalledWith(txMock, {
      actorUserId: "admin-1",
      targetUserId: null,
      action: "ATTENDEE_ATTEMPTS_RESET",
      summary: 'Reset 2 failed attempts for amy@example.com on event ACE-EVT-2026-00025 ("UpLevel Partners LLC")',
      details: {
        scope: "event",
        targetId: EVENT,
        idNumber: "ACE-EVT-2026-00025",
        title: "Dental Leadership Collective Retreat",
        companyId: COMPANY,
        companyName: "UpLevel Partners LLC",
        attendeeEmail: "amy@example.com",
        rowsReset: 2,
        reason: "Host asked",
      },
    });
  });

  it("scopes a course reset by courseId", async () => {
    await expect(
      resetAttendeeAttempts(form({ ...eventForm, scope: "course", targetId: COURSE })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/attempts?ok=reset");
    expect(prismaMock.event.findUnique).not.toHaveBeenCalled();
    expect(txMock.issuedCertificate.updateMany.mock.calls[0][0].where.courseId).toBe(COURSE);
  });

  it("refuses an attendee who already passed, without stamping or auditing", async () => {
    txMock.issuedCertificate.findFirst.mockResolvedValue({ id: "cert-1" });
    await expect(resetAttendeeAttempts(form(eventForm))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/attempts?error=" + encodeURIComponent("This attendee already passed, so there is nothing to reset."),
    );
    expect(txMock.issuedCertificate.updateMany).not.toHaveBeenCalled();
    expect(recordAdminAction).not.toHaveBeenCalled();
  });

  it("refuses when there is nothing left to reset", async () => {
    txMock.issuedCertificate.updateMany.mockResolvedValue({ count: 0 });
    await expect(resetAttendeeAttempts(form(eventForm))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/attempts?error=" + encodeURIComponent("This attendee has no attempts to reset."),
    );
    expect(recordAdminAction).not.toHaveBeenCalled();
  });

  it("refuses a blank reason before any lookup", async () => {
    await expect(resetAttendeeAttempts(form({ ...eventForm, reason: " " }))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/attempts?error=",
    );
    expect(prismaMock.event.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("refuses a target that no longer exists", async () => {
    prismaMock.event.findUnique.mockResolvedValue(null);
    await expect(resetAttendeeAttempts(form(eventForm))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/attempts?error=" + encodeURIComponent("That event no longer exists."),
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
