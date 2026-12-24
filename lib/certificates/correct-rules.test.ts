import { describe, it, expect } from "vitest";
import { correctionSummary, diffCertificateDetails, parseCorrectForm } from "@/lib/certificates/correct-rules";

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";
const VALID = {
  certificateId: CERT_ID,
  attendeeName: " Jane Doe ",
  licenseNumber: " 54321 ",
  licenseType: "RDH",
  sendEmail: "on",
  reason: "Attendee typed the wrong number",
};

describe("parseCorrectForm", () => {
  it("trims the values", () => {
    expect(parseCorrectForm(VALID)).toEqual({
      ok: true,
      data: {
        certificateId: CERT_ID,
        attendeeName: "Jane Doe",
        licenseNumber: "54321",
        licenseType: "RDH",
        sendEmail: true,
        reason: "Attendee typed the wrong number",
      },
    });
  });

  it("reads a blank license number and type as none", () => {
    const parsed = parseCorrectForm({ ...VALID, licenseNumber: " ", licenseType: "" });
    expect(parsed.ok && [parsed.data.licenseNumber, parsed.data.licenseType]).toEqual([null, null]);
  });

  it.each([
    [{ attendeeName: "J" }, "Enter the attendee's full name."],
    [{ licenseNumber: "x".repeat(101) }, "License number is too long."],
    [{ reason: " " }, "Enter a reason for this correction."],
    [{ certificateId: "nope" }, "Invalid request."],
    // A missing field must not be read as "clear the license number".
    [{ licenseNumber: null }, "Invalid request."],
  ])("rejects %o", (patch, error) => {
    expect(parseCorrectForm({ ...VALID, ...patch })).toEqual({ ok: false, error });
  });
});

describe("diffCertificateDetails", () => {
  const current = { attendeeName: "Jane Doe", licenseNumber: "12345", licenseType: "RDH" };

  it("returns only what changed", () => {
    expect(diffCertificateDetails(current, { ...current, licenseNumber: "54321" })).toEqual({
      ok: true,
      changes: { licenseNumber: { from: "12345", to: "54321" } },
    });
  });

  it("treats a stored blank or stray spaces as unchanged", () => {
    expect(
      diffCertificateDetails(
        { attendeeName: "Jane Doe ", licenseNumber: "", licenseType: null },
        { attendeeName: "Jane Doe", licenseNumber: null, licenseType: null },
      ),
    ).toEqual({ ok: false, error: "Nothing changed, so nothing was saved or sent." });
  });

  it("keeps a nonstandard stored license type but refuses a new one", () => {
    expect(diffCertificateDetails({ ...current, licenseType: "DDS" }, { ...current, licenseType: "DDS", licenseNumber: "9" }).ok).toBe(true);
    expect(diffCertificateDetails(current, { ...current, licenseType: "Wizard" })).toEqual({
      ok: false,
      error: "Choose a license type from the list.",
    });
  });
});

describe("correctionSummary", () => {
  it("shows the old and new values", () => {
    expect(
      correctionSummary({ licenseNumber: { from: "12345", to: "54321" }, licenseType: { from: null, to: "RDH" } }),
    ).toBe('license number from "12345" to "54321", license type from none to "RDH"');
  });
});
