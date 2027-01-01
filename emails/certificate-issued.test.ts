import { describe, it, expect } from "vitest";
import { render } from "@react-email/components";
import CertificateIssuedEmail from "@/emails/certificate-issued";

/*
  A regenerated certificate (lib/certificates/regenerate.ts) can reach an
  attendee months after the course, so the email says it is a copy sent again.
  A normal issue must not say so.
*/

const PROPS = {
  attendeeName: "Elisha Allred, RDH",
  courseTitle: "MYO Circle",
  courseIdNumber: "ACE-LEG-00038",
  certificateId: "ad88dfce-4081-45cd-a773-44a37de4a097",
  ceHours: 40,
  completedAt: "April 12, 2025",
  verifyUrl: "https://www.dentalace.org/attend/tok",
  claimUrl: "https://www.dentalace.org/api/protrack/claim-certificate?token=t",
};

const RESENT_LINE = "This is a copy of your certificate, sent again so you have it on file.";

describe("CertificateIssuedEmail", () => {
  it("says a resent certificate is a copy sent again", async () => {
    const html = await render(CertificateIssuedEmail({ ...PROPS, resent: true }));
    expect(html).toContain(RESENT_LINE);
  });

  it("does not say so on a normal issue", async () => {
    const html = await render(CertificateIssuedEmail(PROPS));
    expect(html).not.toContain(RESENT_LINE);
    expect(html).toContain("You passed the course quiz");
  });

  // A certificate issued through a provider's own website: our quiz page is not
  // somewhere that student has been.
  it("leaves out the course button when there is no verifyUrl", async () => {
    const html = await render(CertificateIssuedEmail({ ...PROPS, verifyUrl: undefined }));
    expect(html).not.toContain("View course details");
    expect(html).not.toContain("/attend/");
    expect(html).toContain("Add this certificate to ProTrack");
  });

  it("tells the attendee a corrected certificate replaces the earlier copy", async () => {
    const html = await render(CertificateIssuedEmail({ ...PROPS, corrected: true }));
    expect(html).toContain("This is a corrected certificate. It replaces the copy we sent you before.");
    expect(html).not.toContain(RESENT_LINE);
    expect(CertificateIssuedEmail.subject({ ...PROPS, corrected: true })).toBe(
      "Your corrected CE Certificate: MYO Circle · DentalACE",
    );
  });
});
