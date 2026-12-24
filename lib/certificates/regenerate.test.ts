import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  regenerateCertificate: renders the PDF, stores it, optionally emails it to the
  address on the record, then sets cert_pdf_url and writes one
  CERTIFICATE_REGENERATED audit row in one transaction. A refused certificate
  touches nothing. A failed email still keeps the stored PDF and is recorded.
  A preview sends only to the preview address and writes nothing.
*/

const { renderPdf, renderEventPdf } = vi.hoisted(() => ({ renderPdf: vi.fn(), renderEventPdf: vi.fn() }));
vi.mock("@/lib/pdf/event-certificate", () => ({ renderEventCertificatePdf: renderEventPdf }));
vi.mock("@/lib/pdf/certificate", () => ({ renderCertificatePdf: renderPdf }));
vi.mock("@/lib/protrack/cert-claim-token", () => ({ signCertClaimToken: (id: string) => `signed-${id}` }));

import { regenerateCertificate, type RegenerateDeps } from "@/lib/certificates/regenerate";

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";
const PDF = Buffer.from("%PDF-fake");

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: CERT_ID,
    passed: true,
    eventId: null,
    supersededAt: null,
    attendeeName: "Elisha Allred, RDH",
    attendeeEmail: "lipssealedmyo@gmail.com",
    licenseNumber: null,
    deliveryMethod: null,
    completedAt: new Date("2025-04-12T00:00:00Z"),
    issuedAt: new Date("2025-12-31T22:21:35Z"),
    legacyCertNumber: "LEGACY-DA148-01473",
    certPdfUrl: null,
    companyId: "co-1",
    company: { name: "Airway Circle" },
    course: {
      courseIdNumber: "ACE-LEG-00038",
      attendeeLinkToken: "tok_myo",
      application: { courseTitle: "MYO Circle", ceHours: 40, deliveryMethod: "Live/Online" },
    },
    ...overrides,
  };
}

function makeDeps() {
  const tx = {
    issuedCertificate: { update: vi.fn() },
    adminAuditLog: { create: vi.fn() },
  };
  const deps = {
    db: {
      issuedCertificate: { findUnique: vi.fn(async () => row()) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    uploadPdf: vi.fn(async () => {}),
    sendEmail: vi.fn(async () => {}),
    baseUrl: "https://www.dentalace.org",
  };
  return { deps, tx };
}

const INPUT = { certificateId: CERT_ID, actorUserId: "admin-1", sendEmail: true, reason: "Never received it" };

beforeEach(() => {
  vi.clearAllMocks();
  renderPdf.mockResolvedValue(PDF);
  renderEventPdf.mockResolvedValue(PDF);
});

describe("regenerateCertificate", () => {
  it("stores the PDF, emails the address on the record, then links and audits it", async () => {
    const { deps, tx } = makeDeps();
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);

    expect(result).toEqual({
      status: "done",
      certificateId: CERT_ID,
      attendeeEmail: "lipssealedmyo@gmail.com",
      hadPdf: false,
      emailed: true,
    });
    expect(deps.uploadPdf).toHaveBeenCalledWith(`${CERT_ID}.pdf`, PDF);
    expect(deps.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "lipssealedmyo@gmail.com",
        subject: expect.stringContaining("MYO Circle"),
        attachments: [{ filename: "ACE-LEG-00038-certificate.pdf", content: PDF }],
      }),
    );
    expect(tx.issuedCertificate.update).toHaveBeenCalledWith({
      where: { id: CERT_ID },
      data: { certPdfUrl: `${CERT_ID}.pdf` },
    });
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: "admin-1",
        targetUserId: null,
        action: "CERTIFICATE_REGENERATED",
        details: expect.objectContaining({
          certificateId: CERT_ID,
          legacyCertNumber: "LEGACY-DA148-01473",
          courseIdNumber: "ACE-LEG-00038",
          companyId: "co-1",
          companyName: "Airway Circle",
          attendeeEmail: "lipssealedmyo@gmail.com",
          hadPdf: false,
          emailed: true,
          reason: "Never received it",
        }),
      }),
    });
  });

  it("uploads before emailing, so a sent certificate is always stored", async () => {
    const { deps } = makeDeps();
    const order: string[] = [];
    deps.uploadPdf.mockImplementation(async () => void order.push("upload"));
    deps.sendEmail.mockImplementation(async () => void order.push("email"));
    await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(order).toEqual(["upload", "email"]);
  });

  it("puts a ProTrack claim link signed for this certificate in the email", async () => {
    const { deps } = makeDeps();
    await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    const html = JSON.stringify(deps.sendEmail.mock.calls[0]);
    expect(html).toContain(`claim-certificate?token=signed-${CERT_ID}`);
  });

  it("does not email when not asked to", async () => {
    const { deps, tx } = makeDeps();
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, { ...INPUT, sendEmail: false });
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "done", emailed: false });
    expect(tx.issuedCertificate.update).toHaveBeenCalled();
  });

  it("keeps the stored PDF and records the failure when the email fails", async () => {
    const { deps, tx } = makeDeps();
    deps.sendEmail.mockRejectedValue(new Error("Resend 500"));
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toMatchObject({ status: "done", emailed: false, emailError: "Resend 500" });
    expect(tx.issuedCertificate.update).toHaveBeenCalled();
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ details: expect.objectContaining({ emailed: false, emailError: "Resend 500" }) }),
    });
  });

  it("refuses an ineligible certificate without rendering, storing or sending", async () => {
    const { deps, tx } = makeDeps();
    deps.db.issuedCertificate.findUnique.mockResolvedValue(row({ passed: false }));
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toEqual({ status: "refused", error: "That is a failed quiz attempt, not a certificate." });
    expect(renderPdf).not.toHaveBeenCalled();
    expect(deps.uploadPdf).not.toHaveBeenCalled();
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("reports a storage failure without emailing or linking", async () => {
    const { deps, tx } = makeDeps();
    deps.uploadPdf.mockRejectedValue(new Error("bucket down"));
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toEqual({ status: "failed", error: "The PDF could not be stored: bucket down" });
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(tx.issuedCertificate.update).not.toHaveBeenCalled();
  });

  it("says the email went but was not recorded when the final write fails, so nobody retries", async () => {
    const { deps } = makeDeps();
    deps.db.$transaction.mockRejectedValue(new Error("invalid input value for enum"));
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toEqual({
      status: "unrecorded",
      attendeeEmail: "lipssealedmyo@gmail.com",
      emailed: true,
      error: "invalid input value for enum",
    });
  });

  it("records that a certificate already had a PDF", async () => {
    const { deps } = makeDeps();
    deps.db.issuedCertificate.findUnique.mockResolvedValue(row({ certPdfUrl: `${CERT_ID}.pdf` }));
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toMatchObject({ status: "done", hadPdf: true });
  });

  it("sends a preview only to the preview address and writes nothing", async () => {
    const { deps, tx } = makeDeps();
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, {
      ...INPUT,
      previewTo: "jay@example.com",
    });
    expect(result).toEqual({ status: "preview_sent", to: "jay@example.com" });
    expect(deps.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "jay@example.com",
        subject: expect.stringMatching(/^\[TEST for lipssealedmyo@gmail\.com\] /),
      }),
    );
    expect(deps.uploadPdf).not.toHaveBeenCalled();
    expect(tx.issuedCertificate.update).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("renders an event certificate with the event layout and audits its event", async () => {
    const { deps, tx } = makeDeps();
    deps.db.issuedCertificate.findUnique.mockResolvedValue(
      row({
        eventId: "e1",
        course: null,
        ceHours: 1,
        attendedSessionIds: ["s1"],
        event: {
          name: "Annual Meeting",
          eventIdNumber: "ACE-EVT-2026-00026",
          attendeeLinkToken: "tok_evt",
          sessions: [{ id: "s1", name: "Ethics", durationHours: 1, course: null }],
        },
      }) as never,
    );
    const result = await regenerateCertificate(deps as unknown as RegenerateDeps, INPUT);
    expect(result).toMatchObject({ status: "done", emailed: true });
    expect(renderEventPdf).toHaveBeenCalledWith(expect.objectContaining({ eventName: "Annual Meeting", sessions: ["Ethics"] }));
    expect(renderPdf).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        details: expect.objectContaining({ courseIdNumber: null, eventIdNumber: "ACE-EVT-2026-00026" }),
      }),
    });
  });
});
