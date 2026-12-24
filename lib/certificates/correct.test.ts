import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  correctCertificate: saves the correction and its audit row in one transaction,
  THEN reissues the PDF and email. A refusal or a failed save reissues nothing.
*/

const { regenerate } = vi.hoisted(() => ({ regenerate: vi.fn() }));
vi.mock("@/lib/certificates/regenerate", () => ({ regenerateCertificate: regenerate, REGENERATE_SELECT: { id: true } }));

import { correctCertificate, type CorrectDeps } from "@/lib/certificates/correct";

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";
const INPUT = {
  certificateId: CERT_ID,
  attendeeName: "Jane Doe",
  licenseNumber: "54321",
  licenseType: "RDH",
  sendEmail: true,
  reason: "Typed the wrong number",
  actorUserId: "admin-1",
};
const REISSUED = { status: "done", certificateId: CERT_ID, attendeeEmail: "jane@example.com", hadPdf: true, emailed: true };

function setup(overrides: Record<string, unknown> = {}) {
  const order: string[] = [];
  const row = {
    id: CERT_ID,
    passed: true,
    eventId: null,
    supersededAt: null,
    attendeeName: "Jane Doe",
    attendeeEmail: "jane@example.com",
    licenseNumber: "12345",
    licenseType: "RDH",
    companyId: "co-1",
    company: { name: "Airway Circle" },
    course: { courseIdNumber: "ACE-2026-00001", application: { courseTitle: "MYO", ceHours: 2 } },
    ...overrides,
  };
  const tx = {
    $executeRaw: vi.fn(async () => void order.push("lock")),
    issuedCertificate: {
      findUnique: vi.fn(async () => (order.push("read"), row)),
      update: vi.fn(async () => void order.push("update")),
    },
    adminAuditLog: { create: vi.fn(async () => void order.push("audit")) },
  };
  const deps = {
    db: {
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
        const result = await fn(tx);
        order.push("commit");
        return result;
      }),
    },
  };
  regenerate.mockImplementation(async () => (order.push("reissue"), REISSUED));
  return { deps: deps as unknown as CorrectDeps, tx, order, raw: deps };
}

beforeEach(() => vi.clearAllMocks());

describe("correctCertificate", () => {
  it("locks, saves and audits the change, then reissues the certificate", async () => {
    const { deps, tx, order } = setup();
    const result = await correctCertificate(deps, INPUT);
    expect(order).toEqual(["lock", "read", "update", "audit", "commit", "reissue"]);
    expect(tx.issuedCertificate.update).toHaveBeenCalledWith({ where: { id: CERT_ID }, data: { licenseNumber: "54321" } });
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: {
        actorUserId: "admin-1",
        targetUserId: null,
        action: "CERTIFICATE_DETAILS_CORRECTED",
        summary:
          'Corrected jane@example.com\'s certificate on ACE-2026-00001 ("Airway Circle"): license number from "12345" to "54321"',
        details: {
          certificateId: CERT_ID,
          courseIdNumber: "ACE-2026-00001",
          eventIdNumber: null,
          companyId: "co-1",
          companyName: "Airway Circle",
          attendeeEmail: "jane@example.com",
          changes: { licenseNumber: { from: "12345", to: "54321" } },
          reason: "Typed the wrong number",
        },
      },
    });
    expect(regenerate).toHaveBeenCalledWith(deps, {
      certificateId: CERT_ID,
      actorUserId: "admin-1",
      sendEmail: true,
      reason: "Typed the wrong number",
      corrected: true,
    });
    expect(result).toEqual({
      status: "saved",
      changes: { licenseNumber: { from: "12345", to: "54321" } },
      reissue: REISSUED,
    });
  });

  it.each([
    [{ passed: false }, "That is a failed quiz attempt, not a certificate."],
    [{ licenseNumber: "54321" }, "Nothing changed, so nothing was saved or sent."],
    [{ course: { courseIdNumber: "ACE-LEG-1", application: { courseTitle: "MYO", ceHours: null } } }, /has no CE hours/],
  ])("refuses %o without saving or emailing", async (overrides, error) => {
    const { deps, tx } = setup(overrides);
    const result = await correctCertificate(deps, INPUT);
    expect(result).toEqual({ status: "refused", error: typeof error === "string" ? error : expect.stringMatching(error) });
    expect(tx.issuedCertificate.update).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
  });

  it("reissues nothing when the save fails", async () => {
    const { deps, raw } = setup();
    raw.db.$transaction.mockRejectedValue(new Error("invalid input value for enum"));
    expect(await correctCertificate(deps, INPUT)).toEqual({ status: "failed", error: "invalid input value for enum" });
    expect(regenerate).not.toHaveBeenCalled();
  });
});
