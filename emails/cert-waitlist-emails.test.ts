import { describe, it, expect } from "vitest";
import { render } from "@react-email/components";
import CertLinkBlockedEmail from "@/emails/cert-link-blocked";
import CertWaitlistReadyEmail from "@/emails/cert-waitlist-ready";

/*
  The two emails of the zero-balance path (lib/attend/cert-waitlist.ts): the
  once-a-day alert to the provider and AADB, and the "certificates are back"
  link to a student who joined the waitlist.
*/

const BLOCKED = {
  companyName: "Young Surgical",
  kindLabel: "Course" as const,
  title: "Implant Basics",
  idNumber: "ACE-LEG-00030",
  hasAccountHolder: true,
  buyCertsUrl: "https://www.dentalace.org/company/buy/certs",
  adminUrl: "https://www.dentalace.org/admin/companies/c1",
};

describe("CertLinkBlockedEmail", () => {
  it("names the provider, the course and the next step", async () => {
    const html = await render(CertLinkBlockedEmail(BLOCKED));
    expect(html).toContain("Young Surgical");
    expect(html).toContain("Implant Basics");
    expect(html).toContain("ACE-LEG-00030");
    expect(html).toContain("certificate balance is zero");
    expect(html).toContain(BLOCKED.buyCertsUrl);
    expect(CertLinkBlockedEmail.subject(BLOCKED)).toBe(
      "A student could not get a certificate from Young Surgical · DentalACE",
    );
  });

  it("tells AADB when no one at the provider can sign in to buy", async () => {
    const html = await render(CertLinkBlockedEmail({ ...BLOCKED, hasAccountHolder: false }));
    expect(html).toContain("has no account holder");
    expect(html).toContain(BLOCKED.adminUrl);
  });

  it("does not mention a missing account holder when there is one", async () => {
    const html = await render(CertLinkBlockedEmail(BLOCKED));
    expect(html).not.toContain("has no account holder");
  });

  it("uses no em dashes", async () => {
    const html = await render(CertLinkBlockedEmail({ ...BLOCKED, hasAccountHolder: false }));
    expect(html).not.toContain("—");
  });
});

const READY = {
  attendeeName: "Jane Doe",
  title: "Implant Basics",
  linkUrl: "https://www.dentalace.org/attend/3f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c",
};

describe("CertWaitlistReadyEmail", () => {
  it("greets the student and links back to the course", async () => {
    const html = await render(CertWaitlistReadyEmail(READY));
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Implant Basics");
    expect(html).toContain(READY.linkUrl);
    expect(CertWaitlistReadyEmail.subject(READY)).toBe("Certificates are available for Implant Basics");
  });

  it("uses no em dashes", async () => {
    const html = await render(CertWaitlistReadyEmail(READY));
    expect(html).not.toContain("—");
  });
});
