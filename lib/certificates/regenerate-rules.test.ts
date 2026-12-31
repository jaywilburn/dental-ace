import { describe, it, expect } from "vitest";
import {
  REGENERATE_REASON_MAX,
  certificateDocument,
  certificateSearchWhere,
  checkRegenerable,
  parseRegenerateForm,
  type RegenerateCertRow,
} from "@/lib/certificates/regenerate-rules";

/*
  Pure rules for regenerating a certificate PDF: which certificates qualify,
  what goes on the PDF and in the email, and the admin form. The 4,800 legacy
  imports were never given a PDF, so these rules decide what a legacy row
  prints (first need: Airway Circle, 2026-12-11).
*/

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";
const BASE = "https://www.dentalace.org";

function legacyRow(overrides: Partial<RegenerateCertRow> = {}): RegenerateCertRow {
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
    course: {
      courseIdNumber: "ACE-LEG-00038",
      attendeeLinkToken: "tok_myo",
      application: { courseTitle: "MYO Circle", ceHours: "40.00", deliveryMethod: "Live/Online" },
    },
    ...overrides,
  };
}

describe("checkRegenerable", () => {
  it("accepts a passed course certificate with no PDF", () => {
    expect(checkRegenerable(legacyRow())).toEqual({ ok: true });
  });

  it("accepts a certificate that already has a PDF (regenerate replaces it)", () => {
    expect(checkRegenerable(legacyRow({ certPdfUrl: `${CERT_ID}.pdf` }))).toEqual({ ok: true });
  });

  it("refuses a missing certificate", () => {
    expect(checkRegenerable(null)).toEqual({ ok: false, error: "That certificate no longer exists." });
  });

  it("refuses a failed attempt, which has no certificate to print", () => {
    expect(checkRegenerable(legacyRow({ passed: false }))).toEqual({
      ok: false,
      error: "That is a failed quiz attempt, not a certificate.",
    });
  });

  it("refuses a hidden duplicate legacy copy", () => {
    expect(checkRegenerable(legacyRow({ supersededAt: new Date() }))).toEqual({
      ok: false,
      error: "That is a hidden duplicate. Regenerate the copy that is still shown instead.",
    });
  });

  it("refuses an event certificate whose event was not loaded (the script path)", () => {
    expect(checkRegenerable(legacyRow({ eventId: "e1", course: null }))).toEqual({
      ok: false,
      error: "Event certificates cannot be regenerated here.",
    });
  });

  it("refuses a course with no title rather than printing a placeholder", () => {
    const row = legacyRow();
    row.course!.application.courseTitle = null;
    expect(checkRegenerable(row)).toEqual({
      ok: false,
      error: "ACE-LEG-00038 has no course title, so its certificate cannot be printed.",
    });
  });
});

describe("certificateDocument", () => {
  it("prints the certificate UUID, which /verify can look up, not the legacy number", () => {
    const doc = certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "https://claim" });
    expect(doc.pdfInput.certificateId).toBe(CERT_ID);
    expect(doc.emailProps.certificateId).toBe(CERT_ID);
  });

  it("uses the course title, hours and the attendee's completion date", () => {
    const doc = certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "https://claim" });
    expect(doc.pdfInput).toMatchObject({
      attendeeName: "Elisha Allred, RDH",
      courseTitle: "MYO Circle",
      courseIdNumber: "ACE-LEG-00038",
      ceHours: 40,
      completedAt: new Date("2025-04-12T00:00:00Z"),
    });
    expect(doc.emailProps.completedAt).toBe("April 12, 2025");
  });

  it("falls back to the issue date when a legacy row has no completion date", () => {
    const doc = certificateDocument(legacyRow({ completedAt: null }), { baseUrl: BASE, claimUrl: "x" });
    expect(doc.pdfInput.completedAt).toEqual(new Date("2025-12-31T22:21:35Z"));
  });

  it("prints the attendee's own course format, else the course's", () => {
    expect(
      certificateDocument(legacyRow({ deliveryMethod: "On Demand" }), { baseUrl: BASE, claimUrl: "x" }).pdfInput
        .deliveryMethod,
    ).toBe("On Demand");
    expect(certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "x" }).pdfInput.deliveryMethod).toBe(
      "Live/Online",
    );
  });

  it("stores the PDF where attendee issuance does, keyed by certificate id", () => {
    const doc = certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "x" });
    expect(doc.pdfPath).toBe(`${CERT_ID}.pdf`);
    expect(doc.filename).toBe("ACE-LEG-00038-certificate.pdf");
  });

  it("links the course details page, or /verify when the course has no attendee link", () => {
    expect(certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "x" }).emailProps.verifyUrl).toBe(
      `${BASE}/attend/tok_myo`,
    );
    const row = legacyRow();
    row.course!.attendeeLinkToken = null;
    expect(certificateDocument(row, { baseUrl: BASE, claimUrl: "x" }).emailProps.verifyUrl).toBe(`${BASE}/verify`);
  });

  it("links no course page for a certificate issued through the provider API", () => {
    const links = { baseUrl: BASE, claimUrl: "x" };
    expect(certificateDocument(legacyRow({ apiCredentialId: "cred-1" }), links).emailProps.verifyUrl).toBeUndefined();
    expect(certificateDocument(legacyRow({ apiCredentialId: null }), links).emailProps.verifyUrl).toBe(
      `${BASE}/attend/tok_myo`,
    );
  });

  it("marks the email as a resent copy and carries the claim link", () => {
    const doc = certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "https://claim" });
    expect(doc.emailProps.resent).toBe(true);
    expect(doc.emailProps.claimUrl).toBe("https://claim");
  });
});

describe("parseRegenerateForm", () => {
  const valid = { certificateId: CERT_ID, sendEmail: "on", reason: "Never received it" };

  it("parses the form, treating a checked box as send", () => {
    expect(parseRegenerateForm(valid)).toEqual({
      ok: true,
      data: { certificateId: CERT_ID, sendEmail: true, reason: "Never received it" },
    });
  });

  it("treats an unchecked box (absent field) as do not send", () => {
    const parsed = parseRegenerateForm({ ...valid, sendEmail: null });
    expect(parsed.ok && parsed.data.sendEmail).toBe(false);
  });

  it("requires a reason", () => {
    expect(parseRegenerateForm({ ...valid, reason: "  " })).toEqual({
      ok: false,
      error: "Enter a reason for regenerating this certificate.",
    });
  });

  it("caps the reason length", () => {
    const parsed = parseRegenerateForm({ ...valid, reason: "x".repeat(REGENERATE_REASON_MAX + 1) });
    expect(parsed.ok).toBe(false);
  });

  it("rejects a tampered certificate id", () => {
    expect(parseRegenerateForm({ ...valid, certificateId: "nope" })).toEqual({
      ok: false,
      error: "Invalid request.",
    });
  });
});

describe("certificateSearchWhere", () => {
  it("returns null for an empty or one-character search, so nothing loads", () => {
    expect(certificateSearchWhere("")).toBeNull();
    expect(certificateSearchWhere(" a ")).toBeNull();
  });

  it("matches passed, shown certificates by email, name or legacy number", () => {
    expect(certificateSearchWhere("  Elisha ")).toEqual({
      passed: true,
      supersededAt: null,
      OR: [
        { attendeeEmail: { contains: "Elisha", mode: "insensitive" } },
        { attendeeName: { contains: "Elisha", mode: "insensitive" } },
        { legacyCertNumber: { equals: "Elisha", mode: "insensitive" } },
      ],
    });
  });

  it("also matches the certificate id when the search is a UUID", () => {
    const where = certificateSearchWhere(CERT_ID);
    expect(where?.OR).toContainEqual({ id: CERT_ID });
  });
});

describe("checkRegenerable: CE hours", () => {
  it("refuses a course with no CE hours rather than printing 0.0 hours", () => {
    const row = legacyRow();
    row.course!.application.ceHours = null;
    expect(checkRegenerable(row)).toEqual({
      ok: false,
      error: "ACE-LEG-00038 has no CE hours. Set them with Edit details on the company page first.",
    });
  });

  it("refuses zero hours too", () => {
    const row = legacyRow();
    row.course!.application.ceHours = "0.00";
    expect(checkRegenerable(row).ok).toBe(false);
  });
});

function eventRow(overrides: Partial<RegenerateCertRow> = {}): RegenerateCertRow {
  return legacyRow({
    eventId: "e1",
    course: null,
    legacyCertNumber: null,
    deliveryMethod: "LIVE In Person",
    licenseNumber: "12345",
    ceHours: "3.00",
    attendedSessionIds: ["s2", "s1"],
    company: { name: "AADB" },
    event: {
      name: "Annual Meeting",
      eventIdNumber: "ACE-EVT-2026-00026",
      attendeeLinkToken: "tok_evt",
      sessions: [
        { id: "s1", name: "Ethics", durationHours: "1.00", course: null },
        { id: "s2", name: null, durationHours: null, course: { application: { courseTitle: "Airway", ceHours: "2.00" } } },
        { id: "s3", name: "Not attended", durationHours: "1.00", course: null },
      ],
    },
    ...overrides,
  });
}

describe("event certificates", () => {
  it("accepts an event certificate with its event loaded", () => {
    expect(checkRegenerable(eventRow())).toEqual({ ok: true });
  });

  it("refuses an event certificate with no hours", () => {
    expect(checkRegenerable(eventRow({ ceHours: null }))).toEqual({
      ok: false,
      error: "This event certificate has no CE hours recorded, so it cannot be printed.",
    });
  });

  it("refuses when a credited session no longer exists, rather than dropping it from the certificate", () => {
    expect(checkRegenerable(eventRow({ attendedSessionIds: ["s1", "gone"] }))).toEqual({
      ok: false,
      error: "A session on this certificate no longer exists on the event, so it cannot be printed.",
    });
  });

  it("prints the stored hours and only the credited sessions, in the order first issued", () => {
    const doc = certificateDocument(eventRow(), { baseUrl: BASE, claimUrl: "https://claim" });
    expect(doc.kind).toBe("event");
    expect(doc.filename).toBe("ACE-EVT-2026-00026-certificate.pdf");
    expect(doc.pdfInput).toMatchObject({
      eventName: "Annual Meeting",
      eventIdNumber: "ACE-EVT-2026-00026",
      certificateId: CERT_ID,
      ceHours: 3,
      sessions: ["Airway", "Ethics"],
      sessionHours: [2, 1],
      licenseNumber: "12345",
      deliveryMethod: "LIVE In Person",
      companyName: "AADB",
    });
    expect(doc.emailProps).toMatchObject({
      courseTitle: "Annual Meeting",
      courseIdNumber: "ACE-EVT-2026-00026",
      ceHours: 3,
      verifyUrl: `${BASE}/attend/event/tok_evt`,
    });
  });

  it("leaves per-session hours off when they no longer add up to the certificate's hours", () => {
    const doc = certificateDocument(eventRow({ ceHours: "2.50" }), { baseUrl: BASE, claimUrl: "x" });
    expect(doc.pdfInput).toMatchObject({ ceHours: 2.5, sessions: ["Airway", "Ethics"], sessionHours: undefined });
  });

  it("prints no session list for a full-attendance event", () => {
    const doc = certificateDocument(eventRow({ attendedSessionIds: [] }), { baseUrl: BASE, claimUrl: "x" });
    expect(doc.pdfInput).toMatchObject({ sessions: [] });
  });
});

describe("corrected copies", () => {
  it("tells the attendee it replaces the earlier copy, not that it is the same one resent", () => {
    const doc = certificateDocument(legacyRow(), { baseUrl: BASE, claimUrl: "x" }, { corrected: true });
    expect(doc.emailProps.corrected).toBe(true);
    expect(doc.emailProps.resent).toBe(false);
  });
});
